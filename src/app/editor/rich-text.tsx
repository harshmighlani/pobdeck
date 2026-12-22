import { Slice } from '@tiptap/pm/model'
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react'
import {
  Bold,
  Heading2,
  Italic,
  Link,
  List,
  ListChecks,
  Strikethrough,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useId, useImperativeHandle, useRef, useState, type RefObject } from 'react'
import { merge } from '../../shared/merge.js'
import { linkTargets } from '../modules.js'
import { keepLayout, toEditor, toMarkdownText, type EditorNode } from './convert.js'
import { extensions } from './schema.js'
import { slashMenu, type SlashItem, type SlashListener, type SlashMenu } from './slash.js'

export interface RichTextProps {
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
  focus: () => void
  /** Shows a heading, counting from the top. */
  goToHeading: (index: number) => void
}

/** Turning a long note into Markdown takes a moment, so it waits for a gap in the typing. */
const READ_MS = 200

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
}: RichTextProps) {
  const [start] = useState(() => toEditor(value))
  /** The text that the editor was last given, to compare what it holds with. */
  const given = useRef<{ value: string; saved: string; write: (markdown: string) => string }>(null)
  // Opening a note and leaving it alone must not count as a change, however it was laid out.
  given.current ??= { value, saved: toMarkdownText(start), write: keepLayout(value) }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** Something was typed that has not been passed on. */
  const pending = useRef(false)
  const shown = useRef(outside)
  const [length, setLength] = useState(value.length)
  const [menu, setMenu] = useState<SlashMenu | null>(null)
  const [linking, setLinking] = useState(false)
  const listener = useRef<SlashListener>({
    show: setMenu,
    handleKey: () => false,
    openLink: () => setLinking(true),
  })
  const change = useRef(onChange)
  useEffect(() => {
    change.current = onChange
  })

  const editor = useEditor({
    extensions: [...extensions, slashMenu(() => listener.current)],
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
      pending.current = true
      clearTimeout(timer.current)
      timer.current = setTimeout(() => read.current(), READ_MS)
    },
    onBlur: () => read.current(),
  })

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
      goToHeading: (index) => {
        const heading = editor.view.dom.querySelectorAll('[data-level]')[index]
        if (!heading) return
        editor.commands.focus(editor.view.posAtDOM(heading, 0), { scrollIntoView: false })
        heading.scrollIntoView({ block: 'center' })
      },
    }),
    [editor],
  )

  return (
    <div className="deck-rich-text">
      <Toolbar editor={editor} linking={linking} setLinking={setLinking} />
      <div className="deck-editor" data-seamless={seamless || undefined}>
        <EditorContent editor={editor} />
      </div>
      {menu && menu.items.length > 0 && (
        <SlashMenuList key={menu.query} menu={menu} listener={listener.current} editor={editor} />
      )}
      {length > maxLength && (
        <p className="pds-alert" role="alert">
          This is {(length - maxLength).toLocaleString()} characters too long to save.
        </p>
      )}
    </div>
  )
}

interface ToolButton {
  label: string
  icon: LucideIcon
  isOn: (editor: Editor) => boolean
  run: (editor: Editor) => void
}
const BUTTONS: ToolButton[] = [
  {
    label: 'Bold',
    icon: Bold,
    isOn: (editor) => editor.isActive('bold'),
    run: (editor) => editor.chain().focus().toggleBold().run(),
  },
  {
    label: 'Italic',
    icon: Italic,
    isOn: (editor) => editor.isActive('italic'),
    run: (editor) => editor.chain().focus().toggleItalic().run(),
  },
  {
    label: 'Strike out',
    icon: Strikethrough,
    isOn: (editor) => editor.isActive('strike'),
    run: (editor) => editor.chain().focus().toggleStrike().run(),
  },
  {
    label: 'Heading',
    icon: Heading2,
    isOn: (editor) => editor.isActive('heading'),
    run: (editor) =>
      editor.isActive('heading')
        ? editor.chain().focus().setParagraph().run()
        : editor.chain().focus().setHeading({ level: 2 }).run(),
  },
  {
    label: 'List',
    icon: List,
    isOn: (editor) => editor.isActive('bulletList'),
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    label: 'Tick list',
    icon: ListChecks,
    isOn: (editor) => editor.isActive('taskList'),
    run: (editor) => editor.chain().focus().toggleTaskList().run(),
  },
]
const TABLE_BUTTONS: [string, (editor: Editor) => void][] = [
  ['Add row', (editor) => editor.chain().focus().addRowAfter().run()],
  ['Add column', (editor) => editor.chain().focus().addColumnAfter().run()],
  ['Delete row', (editor) => editor.chain().focus().deleteRow().run()],
  ['Delete column', (editor) => editor.chain().focus().deleteColumn().run()],
  ['Delete table', (editor) => editor.chain().focus().deleteTable().run()],
]

function Toolbar({
  editor,
  linking,
  setLinking,
}: {
  editor: Editor
  linking: boolean
  setLinking: (linking: boolean) => void
}) {
  const active = useEditorState({
    editor,
    selector: ({ editor }) => ({
      on: BUTTONS.map(({ isOn }) => isOn(editor)),
      link: editor.isActive('link'),
      table: editor.isActive('table'),
    }),
  })
  // Keeps the selection, and the keyboard on a phone, where they are.
  const keepFocus = { onPointerDown: (event: { preventDefault(): void }) => event.preventDefault() }

  return (
    <>
      <div className="deck-toolbar" role="group" aria-label="Formatting">
        {BUTTONS.map(({ label, icon: Icon, run }, index) => (
          <button
            key={label}
            type="button"
            className="pds-button pds-button-sm deck-format deck-toggle"
            aria-label={label}
            title={label}
            aria-pressed={active.on[index]}
            {...keepFocus}
            onClick={() => run(editor)}
          >
            <Icon aria-hidden="true" />
          </button>
        ))}
        <button
          type="button"
          className="pds-button pds-button-sm deck-format deck-toggle"
          aria-label="Link"
          title="Link"
          aria-pressed={active.link}
          aria-expanded={linking}
          {...keepFocus}
          onClick={() => setLinking(!linking)}
        >
          <Link aria-hidden="true" />
        </button>
        {active.table &&
          TABLE_BUTTONS.map(([label, run]) => (
            <button
              key={label}
              type="button"
              className="pds-button pds-button-sm"
              {...keepFocus}
              onClick={() => run(editor)}
            >
              {label}
            </button>
          ))}
      </div>
      {linking && <LinkBox editor={editor} onDone={() => setLinking(false)} />}
    </>
  )
}

/** Without a scheme, an address is taken to be a website. */
const complete = (address: string) =>
  /^([a-z][a-z\d+.-]*:|#)/i.test(address) ? address : `https://${address}`

function LinkBox({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const id = useId()
  const existing = String(editor.getAttributes('link').href ?? '')
  const [address, setAddress] = useState(existing)

  const [targets, setTargets] = useState<{ title: string; address: string }[]>([])

  useEffect(() => {
    void Promise.all(linkTargets.map(({ load }) => load())).then(
      (lists) => setTargets(lists.flat()),
      (error) => console.error('Could not list what to link to', error),
    )
  }, [])

  function apply(to = address.trim(), words = to) {
    const href = complete(to)
    const chain = editor.chain().focus().extendMarkRange('link')
    if (editor.state.selection.empty && !existing) {
      const mark = { type: 'link', attrs: { href } }
      chain.insertContent({ type: 'text', text: words, marks: [mark] }).run()
    } else chain.setLink({ href }).run()
    onDone()
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor={id} className="pds-label">
        Address
      </label>
      <input
        id={id}
        className="pds-input deck-address"
        inputMode="url"
        placeholder="https://"
        maxLength={2000}
        autoFocus
        value={address}
        onChange={(event) => setAddress(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== 'Escape') return
          // This sits in the form that saves the note.
          event.preventDefault()
          event.stopPropagation()
          if (event.key === 'Escape') {
            editor.commands.focus()
            onDone()
          } else if (address.trim()) apply()
        }}
      />
      <button
        type="button"
        className="pds-button pds-button-sm pds-button-outline"
        disabled={!address.trim()}
        onClick={() => apply()}
      >
        {existing ? 'Change link' : 'Add link'}
      </button>
      {targets.length > 0 && (
        <select
          className="pds-input deck-address"
          aria-label={linkTargets.map(({ label }) => label).join(' ')}
          value=""
          onChange={({ target }) => {
            const chosen = targets.find(({ address }) => address === target.value)
            if (chosen) apply(chosen.address, chosen.title)
          }}
        >
          <option value="">{linkTargets[0]!.label}…</option>
          {targets.map(({ title, address }) => (
            <option key={address} value={address}>
              {title}
            </option>
          ))}
        </select>
      )}
      {existing && (
        <button
          type="button"
          className="pds-button pds-button-sm"
          onClick={() => {
            editor.chain().focus().extendMarkRange('link').unsetLink().run()
            onDone()
          }}
        >
          Remove link
        </button>
      )}
    </div>
  )
}

function SlashMenuList({
  menu,
  listener,
  editor,
}: {
  menu: SlashMenu
  listener: SlashListener
  editor: Editor
}) {
  const id = useId()
  const list = useRef<HTMLUListElement>(null)
  const [index, setIndex] = useState(0)
  const { items } = menu
  const choose = (item: SlashItem | undefined) => item && menu.command(item)

  useEffect(() => {
    listener.handleKey = (event) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
      if (step) setIndex((index + step + items.length) % items.length)
      else if (event.key === 'Enter' || event.key === 'Tab') choose(items[index])
      else return false
      return true
    }
    return () => {
      listener.handleKey = () => false
    }
  })

  // The top layer keeps it from being cut off by the widget or dialog around the editor.
  useEffect(() => {
    const element = list.current!
    element.showPopover()
    const at = menu.clientRect?.()
    if (!at) return
    const { width, height } = element.getBoundingClientRect()
    const below = at.bottom + height + 8 <= window.innerHeight
    element.style.left = `${Math.max(8, Math.min(at.left, window.innerWidth - width - 8))}px`
    element.style.top = `${below ? at.bottom + 4 : Math.max(8, at.top - height - 4)}px`
  }, [menu])

  // The keyboard stays in the text, so this says which choice is current.
  useEffect(() => {
    const text = editor.view.dom
    text.setAttribute('aria-controls', id)
    text.setAttribute('aria-activedescendant', `${id}-${index}`)
    document.getElementById(`${id}-${index}`)?.scrollIntoView({ block: 'nearest' })
    return () => {
      text.removeAttribute('aria-controls')
      text.removeAttribute('aria-activedescendant')
    }
  }, [editor, id, index])

  return (
    <ul ref={list} id={id} popover="manual" role="listbox" aria-label="Add" className="deck-slash">
      {items.map((item, at) => (
        <li
          key={item.label}
          id={`${id}-${at}`}
          role="option"
          className="deck-slash-item"
          aria-selected={at === index}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => choose(item)}
        >
          <item.icon aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  )
}
