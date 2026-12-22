import { Check } from 'lucide-react'
import { useId, useRef, type ReactNode } from 'react'

export interface MenuItem {
  label: string
  /** Said after the label, such as its keys. */
  hint?: string
  destructive?: boolean
  /** Items with the same one are listed under it. */
  group?: string
  /** Whether it is the current choice, for a menu of choices. */
  checked?: boolean
  run: () => void
}

/** Puts something in the top layer beside what it belongs to, and inside the window. */
export function placeBeside(element: HTMLElement, at: DOMRect, gap = 4, above = false) {
  const { width, height } = element.getBoundingClientRect()
  const fits = at.bottom + gap + height + 8 <= window.innerHeight
  const below = above ? at.top - gap - height < 8 : fits
  element.style.left = `${Math.max(8, Math.min(at.left, window.innerWidth - width - 8))}px`
  element.style.top = `${Math.max(8, below ? at.bottom + gap : at.top - height - gap)}px`
}

/** Moves between the parts of a menu with the arrow keys. */
function moveFocus(menu: HTMLElement, key: string): boolean {
  const items = [...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')]
  const at = items.indexOf(document.activeElement as HTMLElement)
  const next = {
    ArrowDown: (at + 1) % items.length,
    ArrowUp: (at - 1 + items.length) % items.length,
    Home: 0,
    End: items.length - 1,
  }[key]
  if (next === undefined) return false
  items[next]?.focus()
  return true
}

function MenuItems({ items, close }: { items: MenuItem[]; close: () => void }) {
  const item = ({ label, hint, destructive, checked, run }: MenuItem) => (
    <button
      key={label}
      type="button"
      role={checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={checked}
      tabIndex={-1}
      className="deck-menu-item"
      data-destructive={destructive}
      onClick={() => {
        close()
        run()
      }}
    >
      <span>{label}</span>
      {hint && <span className="pds-hint">{hint}</span>}
      {checked && <Check aria-hidden="true" className="deck-button-icon" />}
    </button>
  )
  return [...Map.groupBy(items, ({ group }) => group)].map(([group, members]) =>
    group === undefined ? (
      members.map(item)
    ) : (
      <div key={group} role="group" aria-label={group}>
        <p className="deck-menu-group" aria-hidden="true">
          {group}
        </p>
        {members.map(item)}
      </div>
    ),
  )
}

/** A button that opens a list of actions. */
export function Menu({
  label,
  className = 'pds-button pds-button-sm',
  items,
  onToggle,
  children,
}: {
  /** What the button is called, if its content does not say. */
  label: string
  className?: string
  items: MenuItem[]
  onToggle?: (open: boolean) => void
  children: ReactNode
}) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  return (
    <>
      <button
        ref={button}
        type="button"
        className={className}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        popoverTarget={id}
      >
        {children}
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
        className="deck-menu"
        onToggle={(event) => {
          onToggle?.(event.newState === 'open')
          if (event.newState !== 'open') return
          placeBeside(menu.current!, button.current!.getBoundingClientRect())
          menu.current!.querySelector<HTMLElement>('[role^="menuitem"]')?.focus()
        }}
        onKeyDown={(event) => {
          if (moveFocus(menu.current!, event.key)) event.preventDefault()
          else if (event.key === 'Tab') menu.current!.hidePopover()
        }}
      >
        <MenuItems items={items} close={() => menu.current!.hidePopover()} />
      </div>
    </>
  )
}
