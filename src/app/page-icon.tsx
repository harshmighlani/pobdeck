import { ICON_NAMES } from '../shared/icons.js'
import { isIconName, isPageIcon, MAX_PAGE_ICON } from '../shared/page-icons.js'
import { useState } from 'react'
import { Icon } from './icons.js'

/** A built-in icon or an emoji. Decoration only: the words beside it say what it means. */
export function PageIcon({ icon }: { icon: string }) {
  if (!icon) return null
  if (isIconName(icon)) return <Icon name={icon} />
  return (
    <span className="deck-emoji" aria-hidden="true">
      {icon}
    </span>
  )
}

const EMOJI = 'emoji'
const nameOf = (icon: string) => icon[0]!.toUpperCase() + icon.slice(1)

/** Chooses a built-in icon or takes an emoji. */
export function PageIconInput({
  id,
  value,
  onChange,
}: {
  id: string
  value: string
  onChange: (value: string) => void
}) {
  const [typing, setTyping] = useState(false)
  // Only an empty box needs to be remembered. What is in it says which kind it is.
  const emoji = value === '' ? typing : !isIconName(value)
  return (
    <div className="flex items-center gap-2">
      <select
        id={id}
        className="pds-input"
        value={emoji ? EMOJI : value}
        onChange={({ target }) => {
          setTyping(target.value === EMOJI)
          onChange(target.value === EMOJI ? '' : target.value)
        }}
      >
        <option value="">None</option>
        <option value={EMOJI}>Emoji…</option>
        {ICON_NAMES.map((name) => (
          <option key={name} value={name}>
            {nameOf(name)}
          </option>
        ))}
      </select>
      {emoji ? (
        <input
          className="pds-input deck-emoji-input"
          aria-label="Emoji"
          maxLength={MAX_PAGE_ICON}
          aria-invalid={!isPageIcon(value)}
          value={value}
          onChange={(event) => onChange(event.target.value.trim())}
        />
      ) : (
        <PageIcon icon={value} />
      )}
    </div>
  )
}
