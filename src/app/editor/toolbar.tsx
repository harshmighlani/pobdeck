import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { useEditorState, type Editor } from '@tiptap/react'
import {
  Bold,
  GripVertical,
  Heading2,
  Highlighter,
  Image,
  Italic,
  Link,
  List,
  ListChecks,
  Strikethrough,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useId, useState, type PointerEvent } from 'react'
import { CALLOUTS } from '../../shared/callouts.js'
import { pictureAddress } from '../../shared/pictures.js'
import { Menu } from '../menu.js'
import { addPicture, linkTargets, settingEditors } from '../modules.js'
import { blockAround } from './block-actions.js'
import { blockItems, type ToTask } from './block-handle.js'
import { LANGUAGES, languageOf } from './code-colours.js'
import { Floating } from './floating.js'

interface ToolButton {
  label: string
  icon: LucideIcon
  isOn: (editor: Editor) => boolean
  run: (editor: Editor) => void
}
const MARKS = 4
/** The first few change words, and the rest whole lines. */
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
    label: 'Highlight',
    icon: Highlighter,
    isOn: (editor) => editor.isActive('highlight'),
    run: (editor) => editor.chain().focus().toggleMark('highlight').run(),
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

export type Box = 'link' | 'picture'

export function Toolbar({
  editor,
  box,
  setBox,
  toTask,
}: {
  editor: Editor
  toTask?: ToTask | undefined
  /** Which box is open beside the text. */
  box: Box | null
  setBox: (box: Box | null) => void
}) {
  const active = useEditorState({
    editor,
    selector: ({ editor }) => {
      const { selection, doc } = editor.state
      const picture =
        selection instanceof NodeSelection && selection.node.type.name === 'picture'
          ? String(selection.node.attrs.alt)
          : null
      return {
        on: BUTTONS.map(({ isOn }) => isOn(editor)),
        link: editor.isActive('link'),
        table: editor.isActive('table'),
        code: editor.isActive('codeBlock')
          ? languageOf(editor.getAttributes('codeBlock').language)
          : null,
        callout: editor.isActive('callout')
          ? String(editor.getAttributes('callout').kind).toLowerCase()
          : null,
        picture,
        block: blockAround(doc, selection.from),
      }
    },
  })

  return (
    <div className="deck-toolbar" role="group" aria-label="Formatting" {...keepFocus}>
      <FormatButtons editor={editor} buttons={BUTTONS} on={active.on} />
      <BoxButton label="Link" icon={Link} box="link" open={box} setBox={setBox} on={active.link} />
      {addPicture && (
        <BoxButton label="Picture" icon={Image} box="picture" open={box} setBox={setBox} />
      )}
      {active.block !== null && (
        <Menu
          label="This block"
          className="pds-button pds-button-sm pds-icon-button"
          items={blockItems(editor, active.block, toTask)}
        >
          <GripVertical aria-hidden="true" />
        </Menu>
      )}
      {active.table &&
        TABLE_BUTTONS.map(([label, run]) => (
          <button
            key={label}
            type="button"
            className="pds-button pds-button-sm"
            onClick={() => run(editor)}
          >
            {label}
          </button>
        ))}
      {active.code !== null && (
        <Choice
          label="Language of the code"
          value={active.code}
          choices={{ '': 'Plain', ...LANGUAGES }}
          onChange={(language) =>
            editor
              .chain()
              .focus()
              .updateAttributes('codeBlock', { language: language || null })
              .run()
          }
        />
      )}
      {active.callout !== null && (
        <Choice
          label="Kind of callout"
          value={active.callout}
          choices={Object.fromEntries(
            Object.entries(CALLOUTS).map(([kind, { label }]) => [kind, label]),
          )}
          onChange={(kind) =>
            editor
              .chain()
              .focus()
              .updateAttributes('callout', { kind, fold: kind === 'fold' ? '-' : '' })
              .run()
          }
        />
      )}
      {active.picture !== null && (
        <input
          className="pds-input deck-address"
          aria-label="Description of the picture, for people who cannot see it"
          placeholder="Describe this picture"
          maxLength={300}
          value={active.picture}
          onPointerDown={(event) => event.stopPropagation()}
          onChange={(event) =>
            editor.commands.updateAttributes('picture', { alt: event.target.value })
          }
        />
      )}
    </div>
  )
}

/** Keeps the selection, and the keyboard on a phone, where they are. */
const keepFocus = {
  onPointerDown: (event: PointerEvent) => {
    if (!(event.target as HTMLElement).closest('select, input')) event.preventDefault()
  },
}

function FormatButtons({
  editor,
  buttons,
  on,
}: {
  editor: Editor
  buttons: ToolButton[]
  on: boolean[]
}) {
  return buttons.map(({ label, icon: Icon, run }, index) => (
    <button
      key={label}
      type="button"
      className="pds-button pds-button-sm pds-icon-button deck-toggle"
      aria-label={label}
      title={label}
      aria-pressed={on[index]}
      onClick={() => run(editor)}
    >
      <Icon aria-hidden="true" />
    </button>
  ))
}

function BoxButton({
  label,
  icon: Icon,
  box,
  open,
  setBox,
  on = false,
}: {
  label: string
  icon: LucideIcon
  box: Box
  open: Box | null
  setBox: (box: Box | null) => void
  on?: boolean
}) {
  return (
    <button
      type="button"
      className="pds-button pds-button-sm pds-icon-button deck-toggle"
      aria-label={label}
      title={label}
      aria-pressed={on}
      aria-expanded={open === box}
      onClick={() => setBox(open === box ? null : box)}
    >
      <Icon aria-hidden="true" />
    </button>
  )
}

function Choice({
  label,
  value,
  choices,
  onChange,
}: {
  label: string
  value: string
  choices: Record<string, string>
  onChange: (value: string) => void
}) {
  return (
    <select
      className="pds-input deck-tool-choice"
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {!(value in choices) && <option value={value}>{value}</option>}
      {Object.entries(choices).map(([name, label]) => (
        <option key={name} value={name}>
          {label}
        </option>
      ))}
    </select>
  )
}

/** Where the selected text is in the window. */
export function selectionBox(editor: Editor): DOMRect {
  const { from, to } = editor.state.selection
  const start = editor.view.coordsAtPos(from)
  const end = editor.view.coordsAtPos(to, -1)
  const left = Math.min(start.left, end.left)
  return new DOMRect(left, start.top, Math.abs(end.right - left), end.bottom - start.top)
}

/** The same buttons beside words selected with a mouse. A phone puts its own there. */
export function SelectionButtons({
  editor,
  setBox,
}: {
  editor: Editor
  setBox: (box: Box | null) => void
}) {
  const [shown, setShown] = useState(false)
  const on = useEditorState({
    editor,
    selector: ({ editor }) => BUTTONS.slice(0, MARKS).map(({ isOn }) => isOn(editor)),
  })
  useEffect(() => {
    const hasWords = () => {
      const { selection } = editor.state
      return (
        editor.isFocused &&
        selection instanceof TextSelection &&
        !selection.empty &&
        !editor.isActive('codeBlock')
      )
    }
    const release = (event: globalThis.PointerEvent) => {
      // The browser settles the selection just after this.
      if (event.pointerType === 'mouse') setTimeout(() => setShown(hasWords()))
    }
    const check = () => {
      if (!hasWords()) setShown(false)
    }
    document.addEventListener('pointerup', release)
    editor.on('selectionUpdate', check)
    editor.on('update', check)
    editor.on('blur', check)
    return () => {
      document.removeEventListener('pointerup', release)
      editor.off('selectionUpdate', check)
      editor.off('update', check)
      editor.off('blur', check)
    }
  }, [editor])
  if (!shown) return null
  return (
    <Floating at={() => selectionBox(editor)} above label="Formatting for the selected words">
      <div className="flex gap-1" {...keepFocus}>
        <FormatButtons editor={editor} buttons={BUTTONS.slice(0, MARKS)} on={on} />
        <button
          type="button"
          className="pds-button pds-button-sm pds-icon-button"
          aria-label="Link"
          title="Link"
          onClick={() => {
            setShown(false)
            setBox('link')
          }}
        >
          <Link aria-hidden="true" />
        </button>
      </div>
    </Floating>
  )
}

/** Chooses one of the deck's pictures, or adds one from this device. */
export function PictureBox({
  editor,
  onChoose,
  onDone,
}: {
  editor: Editor
  onChoose: (address: string) => void
  onDone: () => void
}) {
  const id = useId()
  const Picker = settingEditors.image
  if (!Picker) return null
  return (
    <div
      className="grid gap-2"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        editor.commands.focus()
        onDone()
      }}
    >
      <label htmlFor={id} className="pds-label">
        Picture
      </label>
      <Picker
        id={id}
        value=""
        required={false}
        onChange={(picture) => {
          if (picture) onChoose(pictureAddress(picture))
          onDone()
        }}
      />
    </div>
  )
}

/** Without a scheme, an address is taken to be a website. */
const complete = (address: string) =>
  /^([a-z][a-z\d+.-]*:|#)/i.test(address) ? address : `https://${address}`

export function LinkBox({ editor, onDone }: { editor: Editor; onDone: () => void }) {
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
    <div className="grid gap-2">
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
