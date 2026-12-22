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
import { useEffect, useId, useRef, useState } from 'react'
import { linkTargets } from '../modules.js'
import { toEditor, toMarkdownText, type EditorNode } from './convert.js'
import { extensions } from './schema.js'
import { slashMenu, type SlashItem, type SlashListener, type SlashMenu } from './slash.js'

export interface RichTextProps {
  label: string
  /** Markdown to start with. Later changes to it are ignored. */
  value: string
  onChange: (value: string) => void
  maxLength: number
  autoFocus?: boolean
}

/** Edits Markdown as formatted text. Loaded only when someone starts to write. */
export default function RichText({ label, value, onChange, maxLength, autoFocus }: RichTextProps) {
  const [start] = useState(() => {
    const content = toEditor(value)
    // Opening a note and leaving it alone must not count as a change, however it was laid out.
    return { content, value, saved: toMarkdownText(content) }
  })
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
    content: start.content,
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
    onUpdate: ({ editor }) => {
      const markdown = toMarkdownText(editor.getJSON() as EditorNode)
      const next = markdown === start.saved ? start.value : markdown
      setLength(next.length)
      change.current(next)
    },
  })

  return (
    <div className="grid gap-2">
      <Toolbar editor={editor} linking={linking} setLinking={setLinking} />
      <div className="deck-editor">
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
      <div className="flex flex-wrap gap-1" role="group" aria-label="Formatting">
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
