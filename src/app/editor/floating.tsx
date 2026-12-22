import { useEffect, useRef, type ReactNode } from 'react'
import { placeBeside } from '../menu.js'

/**
 * Something beside the text it belongs to. The top layer keeps it from being cut off by the widget
 * or dialog around the editor.
 */
export function Floating({
  at,
  above = false,
  label,
  onLeave,
  children,
}: {
  at: () => DOMRect
  above?: boolean
  label: string
  /** Called when something else is pressed. */
  onLeave?: () => void
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const place = useRef(at)
  const leave = useRef(onLeave)
  useEffect(() => {
    place.current = at
    leave.current = onLeave
  })
  useEffect(() => {
    const element = box.current!
    element.showPopover()
    const move = () => placeBeside(element, place.current(), 8, above)
    move()
    const size = new ResizeObserver(move)
    size.observe(element)
    const press = (event: PointerEvent) => {
      if (!element.contains(event.target as Node)) leave.current?.()
    }
    window.addEventListener('scroll', move, { capture: true, passive: true })
    document.addEventListener('pointerdown', press)
    return () => {
      size.disconnect()
      window.removeEventListener('scroll', move, { capture: true })
      document.removeEventListener('pointerdown', press)
    }
  }, [above])
  return (
    <div ref={box} popover="manual" role="group" aria-label={label} className="deck-floating">
      {children}
    </div>
  )
}
