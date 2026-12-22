import { Extension } from '@tiptap/core'
import { Slice } from '@tiptap/pm/model'
import type { Transaction } from '@tiptap/pm/state'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import { useEffect, useImperativeHandle, useRef, useState, type RefObject } from 'react'
import { ErrorMessage } from '../action.js'
import { merge } from '../../shared/merge.js'
import { addPicture, linkTargets, makeTask } from '../modules.js'
import { blockAround, linkTick, moveBlock } from './block-actions.js'
import { BlockHandle } from './block-handle.js'
import { withViews } from './callout-view.js'
import { CodeColours } from './code-colours.js'
import { keepLayout, toEditor, toMarkdownText, type EditorNode } from './convert.js'
import { Floating } from './floating.js'
import { extensions } from './schema.js'
import { typingMenus, type LinkTarget, type MenuListener, type OpenMenu } from './slash.js'
import {
  LinkBox,
  PictureBox,
  SelectionButtons,
  selectionBox,
  Toolbar,
  type Box,
} from './toolbar.js'
import { TypingMenu } from './typing-menu.js'

export interface RichTextProps {
  /** Says where this is, for a task made of a tick box. Without it, that is not offered. */
  from?: () => string
  label: string
  /** Markdown to start with. Later changes to it are ignored, unless `outside` changes too. */
  value: string
  /** Goes up when `value` was changed by something other than typing here. */
  outside?: number
  /** Returns false if it is based on an older `outside`, and so cannot be used as it is. */
  onChange: (value: string, outside: number) => void | false
  maxLength: number
  autoFocus?: boolean
  /** Without a box around it, for text that has the page to itself. */
  seamless?: boolean
  /** Filled in with ways to move around the text. */
  handle?: RefObject<RichTextHandle | null>
}
export interface RichTextHandle {
  /** Passes on what was typed a moment ago, now. */
  read: () => void
  focus: () => void
  /** Shows a heading, counting from the top. */
  goToHeading: (index: number) => void
}

const MoveKeys = Extension.create({
  name: 'moveKeys',
  addKeyboardShortcuts() {
    const move = (by: -1 | 1) => () => {
      const { doc, selection } = this.editor.state
      const from = blockAround(doc, selection.from)
      return from !== null && moveBlock(this.editor, from, by)
    }
    return { 'Alt-Shift-ArrowUp': move(-1), 'Alt-Shift-ArrowDown': move(1) }
  },
})

/** Turning a long note into Markdown takes a moment, so it waits for a gap in the typing. */
const READ_MS = 200
const LONGEST_MS = 1000

/** Puts new text in, touching only the part that differs so that the cursor stays where it is. */
function replaceText(editor: Editor, markdown: string) {
  const { state, view } = editor
  const next = state.schema.nodeFromJSON(toEditor(markdown))
  const start = state.doc.content.findDiffStart(next.content)
  const ends = state.doc.content.findDiffEnd(next.content)
  if (start === null || !ends) return
  // Repeated words can make the two ends overlap the start.
  const overlap = Math.max(0, start - Math.min(ends.a, ends.b))
  const change = state.tr.replace(start, ends.a + overlap, next.slice(start, ends.b + overlap))
  view.dispatch(change.setMeta('addToHistory', false).setMeta('outside', true))
}

/** Loaded once for each time the editor opens, as it is asked for at every letter. */
async function loadTargets(): Promise<LinkTarget[]> {
  try {
    return (await Promise.all(linkTargets.map(({ load }) => load()))).flat()
  } catch (error) {
    console.error('Could not list what to link to', error)
    return []
  }
}

const picturesIn = (data: DataTransfer | null) =>
  [...(data?.files ?? [])].filter(({ type }) => type.startsWith('image/'))

/** Goes to a page of the deck here, and to any other in a new tab. */
function follow(link: HTMLAnchorElement) {
  const address = link.getAttribute('href') ?? ''
  if (address.startsWith('#')) window.location.hash = address
  else if (/^(https?|mailto):/i.test(address)) window.open(address, '_blank', 'noopener')
}

/** Edits Markdown as formatted text. Loaded only when someone starts to write. */
export default function RichText({
  label,
  value,
  outside = 0,
  onChange,
  maxLength,
  autoFocus,
  seamless = false,
  handle,
  from,
}: RichTextProps) {
  const [start] = useState(() => toEditor(value))
  /** The text that the editor was last given, to compare what it holds with. */
  const given = useRef<{ value: string; saved: string; write: (markdown: string) => string }>(null)
  // Opening a note and leaving it alone must not count as a change, however it was laid out.
  given.current ??= { value, saved: toMarkdownText(start), write: keepLayout(value) }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const since = useRef(0)
  /** Something was typed that has not been passed on. */
  const pending = useRef(false)
  const shown = useRef(outside)
  const [length, setLength] = useState(value.length)
  const [menu, setMenu] = useState<OpenMenu | null>(null)
  const [box, setBox] = useState<Box | null>(null)
  const [adding, setAdding] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)
  const targets = useRef<Promise<LinkTarget[]>>(null)
  const creator = linkTargets.find(({ create }) => create)?.create
  const listener = useRef<MenuListener>({
    show: setMenu,
    handleKey: () => false,
    openLink: () => setBox('link'),
    openPicture: () => setBox('picture'),
    hasPictures: addPicture !== undefined,
    linkTargets: () => (targets.current ??= loadTargets()),
    createTarget:
      creator &&
      ((title) => {
        const { address, done } = creator(title)
        targets.current = null
        done.catch((error: Error) =>
          setProblem(`“${title}” could not be added, so its link goes nowhere. ${error.message}`),
        )
        return { title, address }
      }),
  })
  const change = useRef(onChange)
  useEffect(() => {
    change.current = onChange
  })

  const editor = useEditor({
    extensions: [
      ...withViews(extensions),
      CodeColours,
      MoveKeys,
      typingMenus(() => listener.current),
    ],
    content: start,
    // The deck's content policy blocks added styles, so they are in dashboard.css.
    injectCSS: false,
    autofocus: autoFocus ? 'end' : false,
    editorProps: {
      attributes: {
        class: 'deck-prose',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
      },
      handleClick: (view, _position, event) => {
        const link = (event.target as HTMLElement).closest?.('a')
        if (!link || event.button !== 0 || !view.state.selection.empty) return false
        event.preventDefault()
        follow(link)
        return true
      },
      handlePaste: (_view, event) => {
        const pictures = picturesIn(event.clipboardData)
        // Text copied from an office app comes with a picture of itself.
        if (pictures.length === 0 || event.clipboardData?.getData('text/plain')) return false
        void addAll(pictures, editor.state.selection.from)
        return true
      },
      handleDrop: (view, event, _slice, moved) => {
        const pictures = picturesIn(event.dataTransfer)
        if (moved || pictures.length === 0) return false
        event.preventDefault()
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY })
        void addAll(pictures, at?.pos ?? view.state.selection.from)
        return true
      },
      // Pasted Markdown arrives formatted. Pasting without formatting leaves it as it is.
      clipboardTextParser: (text, _context, plain, view) => {
        const node = plain
          ? {
              type: 'doc',
              content: text.split(/\r?\n/).map((line) => ({
                type: 'paragraph',
                content: line ? [{ type: 'text', text: line }] : [],
              })),
            }
          : toEditor(text.replaceAll('\r\n', '\n'))
        return Slice.maxOpen(view.state.schema.nodeFromJSON(node).content)
      },
    },
    onUpdate: ({ transaction }) => {
      if (transaction.getMeta('outside')) return
      if (!pending.current) since.current = Date.now()
      pending.current = true
      clearTimeout(timer.current)
      // Not later than this, however long the typing goes on.
      const left = since.current + LONGEST_MS - Date.now()
      timer.current = setTimeout(() => read.current(), Math.max(0, Math.min(READ_MS, left)))
    },
    onBlur: () => read.current(),
  })

  /** Puts a picture on a line of its own, unless there is no room for one. */
  function insertPicture(src: string, at: number) {
    const { state, view } = editor
    const { picture, paragraph } = state.schema.nodes
    const place = state.doc.resolve(Math.min(at, state.doc.content.size))
    const node = picture!.create({ src })
    const inTable = editor.isActive('table')
    const { tr } = state
    if (place.depth === 0) tr.insert(place.pos, paragraph!.create(null, node))
    else if (inTable || (place.parent.type === paragraph && place.parent.content.size === 0))
      tr.insert(place.pos, node)
    else tr.insert(place.after(), paragraph!.create(null, node))
    view.dispatch(tr.scrollIntoView())
  }

  /** Follows a place in the text while something else goes on. */
  function follower(position: number) {
    let at = position
    const move = ({ transaction }: { transaction: Transaction }) => {
      at = transaction.mapping.map(at)
    }
    editor.on('transaction', move)
    return { at: () => at, stop: () => editor.off('transaction', move) }
  }

  const make = makeTask
  const toTask =
    from && make
      ? (position: number) =>
          void (async () => {
            const words = editor.state.doc.nodeAt(position)?.firstChild?.textContent.trim()
            if (!words) return
            const place = follower(position)
            setProblem(null)
            try {
              const address = await make(words.slice(0, 200), from())
              if (!editor.isDestroyed) linkTick(editor, place.at(), address)
            } catch (error) {
              setProblem((error as Error).message)
            }
            place.stop()
          })()
      : undefined

  /** Uploads pictures, then puts them where they were dropped, which may have moved by then. */
  async function addAll(files: File[], position: number) {
    if (!addPicture) return
    const place = follower(position)
    setProblem(null)
    setAdding((count) => count + files.length)
    for (const file of files) {
      try {
        const address = await addPicture(file)
        if (!editor.isDestroyed) insertPicture(address, place.at())
      } catch (error) {
        setProblem((error as Error).message)
      }
      setAdding((count) => count - 1)
    }
    place.stop()
  }

  /** Passes on what has been typed, if anything has since the last time. */
  const read = useRef(() => {})
  const current = () => {
    const { value, saved, write } = given.current!
    const markdown = toMarkdownText(editor.getJSON() as EditorNode)
    return markdown === saved ? value : write(markdown)
  }
  useEffect(() => {
    read.current = () => {
      clearTimeout(timer.current)
      if (!pending.current) return
      const next = current()
      setLength(next.length)
      // If it is refused, newer text is about to arrive below, and what was typed joins it there.
      if (change.current(next, shown.current) !== false) pending.current = false
    }
  })
  useEffect(() => {
    // Before the page itself hears of it, as that is when it saves.
    const leave = () => read.current()
    window.addEventListener('visibilitychange', leave, true)
    return () => {
      window.removeEventListener('visibilitychange', leave, true)
      leave()
    }
  }, [])

  useEffect(() => {
    if (shown.current === outside) return
    shown.current = outside
    // Words typed in the last moment have not been passed on, so they are not in the new text.
    const text = pending.current ? merge(given.current!.value, current(), value).text : value
    replaceText(editor, text)
    given.current = {
      value,
      saved: toMarkdownText(editor.getJSON() as EditorNode),
      write: keepLayout(value),
    }
    setLength(text.length)
    if (pending.current) read.current()
  }, [editor, outside, value])

  // How much of the window a phone's keyboard covers, for the buttons to sit on top of it.
  useEffect(() => {
    const view = window.visualViewport
    if (!seamless || !view) return
    const measure = () => {
      const covered = Math.max(0, window.innerHeight - view.height - view.offsetTop)
      document.documentElement.style.setProperty('--deck-keyboard', `${covered}px`)
    }
    measure()
    view.addEventListener('resize', measure)
    view.addEventListener('scroll', measure)
    return () => {
      view.removeEventListener('resize', measure)
      view.removeEventListener('scroll', measure)
      document.documentElement.style.removeProperty('--deck-keyboard')
    }
  }, [seamless])

  useImperativeHandle(
    handle,
    () => ({
      focus: () => editor.commands.focus('start'),
      read: () => read.current(),
      goToHeading: (index) => {
        const heading = editor.view.dom.querySelectorAll(':scope > [data-level]')[index]
        if (!heading) return
        editor.commands.focus(editor.view.posAtDOM(heading, 0), { scrollIntoView: false })
        heading.scrollIntoView({ block: 'center' })
      },
    }),
    [editor],
  )

  return (
    <div className="deck-rich-text">
      <Toolbar editor={editor} box={box} setBox={setBox} toTask={toTask} />
      <div className="deck-editor" data-seamless={seamless || undefined}>
        <EditorContent editor={editor} />
        {seamless && <BlockHandle editor={editor} toTask={toTask} />}
      </div>
      <SelectionButtons editor={editor} setBox={setBox} />
      {box && (
        <Floating
          at={() => selectionBox(editor)}
          label={box === 'link' ? 'Link' : 'Picture'}
          onLeave={() => setBox(null)}
        >
          {box === 'link' ? (
            <LinkBox editor={editor} onDone={() => setBox(null)} />
          ) : (
            <PictureBox
              editor={editor}
              onChoose={(address) => insertPicture(address, editor.state.selection.from)}
              onDone={() => setBox(null)}
            />
          )}
        </Floating>
      )}
      {menu && menu.items.length > 0 && (
        <TypingMenu key={menu.query} menu={menu} listener={listener.current} editor={editor} />
      )}
      <p className="pds-hint" role="status" hidden={adding === 0}>
        {adding > 0 && (adding === 1 ? 'Adding a picture…' : `Adding ${adding} pictures…`)}
      </p>
      <ErrorMessage error={problem} />
      {length > maxLength && (
        <p className="pds-alert pds-tone-destructive" role="alert">
          This is {(length - maxLength).toLocaleString()} characters too long to save.
        </p>
      )}
    </div>
  )
}
