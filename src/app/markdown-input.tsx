import { Bold, Heading2, Italic, Link, List, ListChecks, type LucideIcon } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { applyFormat, FORMATS, type Format } from '../shared/markdown.js'
import { Markdown } from './markdown.js'

const BUTTONS: Record<Format, { label: string; icon: LucideIcon }> = {
  bold: { label: 'Bold', icon: Bold },
  italic: { label: 'Italic', icon: Italic },
  heading: { label: 'Heading', icon: Heading2 },
  list: { label: 'List', icon: List },
  ticks: { label: 'Tick list', icon: ListChecks },
  link: { label: 'Link', icon: Link },
}
const KEYS: Record<string, Format> = { b: 'bold', i: 'italic' }

/** A box for writing Markdown, with buttons for people who do not know it. */
export function MarkdownInput({
  id,
  value,
  onChange,
  maxLength,
  rows = 5,
  required = false,
  label,
  describedBy,
  autoFocus = false,
  startWithPreview = false,
}: {
  id?: string
  value: string
  onChange: (value: string) => void
  maxLength: number
  rows?: number
  required?: boolean
  /** Only if there is no label element for the id. */
  label?: string
  describedBy?: string | undefined
  autoFocus?: boolean
  /** Shows text that is already there with its formatting, until someone chooses to edit it. */
  startWithPreview?: boolean
}) {
  const ownId = useId()
  const box = useRef<HTMLTextAreaElement>(null)
  const [previewing, setPreviewing] = useState(startWithPreview && value.trim() !== '')

  function format(chosen: Format) {
    const input = box.current!
    const edit = applyFormat(input.value, input.selectionStart, input.selectionEnd, chosen)
    if (input.value.length - (edit.to - edit.from) + edit.insert.length > maxLength) return
    input.focus()
    input.setSelectionRange(edit.from, edit.to)
    // Old, but the only way to change the text that the browser's own undo still works with.
    if (!document.execCommand('insertText', false, edit.insert)) {
      input.setRangeText(edit.insert, edit.from, edit.to)
      onChange(input.value)
    }
    // After React has put the new value in the box, which moves the cursor.
    requestAnimationFrame(() => input.setSelectionRange(...edit.select))
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Formatting">
        {!previewing &&
          FORMATS.map((name) => {
            const { label: title, icon: Icon } = BUTTONS[name]
            return (
              <button
                key={name}
                type="button"
                className="pds-button pds-button-sm pds-icon-button"
                aria-label={title}
                title={title}
                onClick={() => format(name)}
              >
                <Icon aria-hidden="true" />
              </button>
            )
          })}
        <button
          type="button"
          className="pds-button pds-button-sm"
          disabled={!previewing && value.trim() === ''}
          onClick={() => {
            setPreviewing(!previewing)
            if (previewing) requestAnimationFrame(() => box.current?.focus())
          }}
        >
          {previewing ? 'Edit text' : 'Preview'}
        </button>
      </div>
      {previewing && (
        <div className="deck-panel">
          <Markdown text={value} />
        </div>
      )}
      <textarea
        ref={box}
        id={id ?? ownId}
        className="pds-input pds-textarea"
        hidden={previewing}
        aria-label={label}
        aria-describedby={describedBy}
        rows={rows}
        maxLength={maxLength}
        required={required}
        autoFocus={autoFocus && !previewing}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          const chosen = KEYS[event.key.toLowerCase()]
          if (!chosen || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
          event.preventDefault()
          format(chosen)
        }}
      />
    </div>
  )
}
