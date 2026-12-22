import { Move, Pencil, Trash2 } from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  COLUMNS,
  MAX_HEIGHT,
  MIN_SIZE,
  moveTo,
  settle,
  stack,
  UNITS_PER_ROW,
  type Box,
  type Layout,
  type Placed,
} from '../shared/grid.js'
import { ErrorMessage, useAction } from './action.js'
import { runCommand, type DashboardInfo, type Widget } from './api.js'
import { Boundary } from './boundary.js'
import { useDeck } from './deck.js'
import { Heading } from './icons.js'
import { useNaturalHeights } from './measure.js'
import { ownTitles, widgetComponents } from './modules.js'
import { EditWidgetDialog } from './widget-dialogs.js'

// Pixels from the edge of the window, and pixels a frame.
const SCROLL_EDGE = 56
const SCROLL_STEP = 8
/** The space below a widget, `--pds-space-4`, in layout units. */
const GAP = 4

type Mode = 'move' | 'resize'
interface Drag {
  id: string
  kind: Layout
  /** Where the widget would be without the others in the way. */
  target: Box
  layout: Placed[]
  /** Whether the owner has chosen a height for a widget that fitted its content. */
  setsHeight: boolean
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

function shift(start: Box, mode: Mode, width: number, columns: number, rows: number): Box {
  return mode === 'move'
    ? {
        ...start,
        x: clamp(start.x + columns, 0, width - start.w),
        y: Math.max(start.y + rows, 0),
      }
    : {
        ...start,
        w: clamp(start.w + columns, MIN_SIZE, width - start.x),
        h: clamp(start.h + rows, MIN_SIZE, MAX_HEIGHT),
      }
}

const samePlace = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h

export function Dashboard({
  widgets: unordered,
  dashboards,
  layout: kind,
  editing,
  target,
  onShown,
}: {
  widgets: Widget[]
  dashboards: DashboardInfo[]
  layout: Layout
  editing: boolean
  /** The id of a widget to bring into view. */
  target: string | null
  onShown: () => void
}) {
  const field = kind === 'phone' ? 'phone' : 'position'
  const columns = COLUMNS[kind]
  // Reading order, for the keyboard and screen readers. It stays put during a drag.
  const widgets = unordered.toSorted((a, b) => a[field].y - b[field].y || a[field].x - b[field].x)
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const [started, setDrag] = useState<Drag | null>(null)
  // The layout can switch part way through, for example when a phone is turned.
  const drag = started?.kind === kind ? started : null
  const [opened, setOpened] = useState<Widget | null>(null)
  const grid = useRef<HTMLUListElement>(null)

  useEffect(() => {
    if (target === null) return
    const item = grid.current?.querySelector<HTMLElement>(`[data-widget="${CSS.escape(target)}"]`)
    item?.scrollIntoView({ block: 'center' })
    item?.focus({ preventScroll: true })
    onShown()
  }, [target, onShown])

  const heights = useNaturalHeights(grid, `${kind} ${widgets.map(({ id }) => id).join()}`, editing)
  /** Its place in rows, for arranging. One that fits its content has the rows that takes. */
  const boxOf = (widget: Widget): Box => {
    const natural = heights[widget.id]
    if (widget.height === 'fixed' || !natural) return widget[field]
    const rows = Math.ceil((natural + GAP) / UNITS_PER_ROW)
    return { ...widget[field], h: clamp(rows, MIN_SIZE, MAX_HEIGHT) }
  }
  const current: Placed[] = settle(widgets.map((widget) => ({ id: widget.id, ...boxOf(widget) })))
  const layout = drag?.layout ?? current

  // When not arranging, each widget takes just the space it needs.
  const spans = widgets.map((widget) => {
    const chosen = widget[field].h * UNITS_PER_ROW
    const natural = heights[widget.id]
    if (natural === undefined) return chosen
    if (natural === 0) return 0
    if (widget.height === 'fit') return natural + GAP
    // Scrolling inside a page that scrolls is awkward on a phone.
    return kind === 'phone' ? Math.max(chosen, natural + GAP) : chosen
  })
  const tops = stack(widgets.map((widget, index) => ({ ...widget[field], h: spans[index]! })))

  const preview = (id: string, target: Box): Drag => {
    const widget = widgets.find((candidate) => candidate.id === id)!
    const setsHeight = widget.height === 'fit' && target.h !== boxOf(widget).h
    const next = { id, kind, target, setsHeight, layout: moveTo(current, id, target) }
    setDrag(next)
    return next
  }

  function save(final: Drag | null) {
    const changed = final?.layout.some(
      (box) =>
        !samePlace(
          box,
          current.find(({ id }) => id === box.id)!,
        ),
    )
    if (!final || !changed) return setDrag(null)
    const moved = final.layout.flatMap(({ id, ...position }) => {
      const { version, [field]: saved } = widgets.find((candidate) => candidate.id === id)!
      // A height chosen by hand counts even if it is the one saved from before it fitted its content.
      const sets = id === final.id && final.setsHeight
      if (!sets && samePlace(saved, position)) return []
      return [{ id, version, position, ...(sets && { height: 'fixed' }) }]
    })
    void run(async () => {
      try {
        await runCommand('dashboard_arrange', { layout: kind, widgets: moved })
      } finally {
        await refresh()
        setDrag(null)
      }
    })
  }

  function startDrag(event: ReactPointerEvent, widget: Widget, mode: Mode) {
    if (busy || event.button !== 0 || !grid.current) return
    event.preventDefault()
    ;(event.currentTarget as HTMLElement).focus()
    const { clientX, clientY, pointerId } = event
    const style = getComputedStyle(grid.current)
    const gap = parseFloat(style.columnGap)
    const column = (grid.current.clientWidth + gap) / columns
    const row = parseFloat(style.gridAutoRows) + gap
    const startScroll = window.scrollY
    let latest: Drag | null = null
    const start = boxOf(widget)
    let pointer = { x: clientX, y: clientY }

    const follow = () => {
      const across = Math.round((pointer.x - clientX) / column)
      const down = Math.round((pointer.y - clientY + window.scrollY - startScroll) / row)
      latest = preview(widget.id, shift(start, mode, columns, across, down))
    }
    const controller = new AbortController()
    // Scroll while the pointer is held near the top or bottom of the window.
    const scroll = () => {
      if (controller.signal.aborted) return
      const step =
        pointer.y < SCROLL_EDGE ? -1 : pointer.y > window.innerHeight - SCROLL_EDGE ? 1 : 0
      const before = window.scrollY
      if (step && latest) window.scrollBy(0, step * SCROLL_STEP)
      if (window.scrollY !== before) follow()
      requestAnimationFrame(scroll)
    }
    requestAnimationFrame(scroll)
    const listen = (type: string, handle: (event: PointerEvent) => void) =>
      window.addEventListener(type, handle as EventListener, { signal: controller.signal })
    listen('pointermove', (move) => {
      if (move.pointerId !== pointerId) return
      pointer = { x: move.clientX, y: move.clientY }
      follow()
    })
    listen('pointerup', (up) => {
      if (up.pointerId !== pointerId) return
      controller.abort()
      save(latest)
    })
    const cancel = () => {
      controller.abort()
      setDrag(null)
    }
    listen('pointercancel', cancel)
    window.addEventListener('keydown', (key) => key.key === 'Escape' && cancel(), {
      signal: controller.signal,
    })
  }

  function handleKey(event: KeyboardEvent, widget: Widget, mode: Mode) {
    if (busy) return
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      event.key
    ]
    if (step) {
      event.preventDefault()
      const from = drag?.id === widget.id ? drag.target : boxOf(widget)
      preview(widget.id, shift(from, mode, columns, step[0]!, step[1]!))
    } else if (event.key === 'Enter' && drag) {
      event.preventDefault()
      save(drag)
    } else if (event.key === 'Escape') {
      setDrag(null)
    }
  }

  const handleProps = (widget: Widget, mode: Mode) => ({
    type: 'button' as const,
    onPointerDown: (event: ReactPointerEvent) => startDrag(event, widget, mode),
    onKeyDown: (event: KeyboardEvent) => handleKey(event, widget, mode),
    onBlur: () => {
      if (drag && !busy) save(drag)
    },
  })
  const dragged = drag && layout.find((box) => box.id === drag.id)

  return (
    <>
      <ErrorMessage error={error} />
      <p className="sr-only" role="status">
        {dragged &&
          `Column ${dragged.x + 1}, row ${dragged.y + 1}, ${dragged.w} wide, ${dragged.h} high. Press Enter to save or Escape to cancel.`}
      </p>
      <ul ref={grid} className="deck-grid" data-editing={editing || undefined}>
        {widgets.map((widget, index) => {
          const box = editing
            ? (layout.find((candidate) => candidate.id === widget.id) ?? widget[field])
            : { ...widget[field], y: tops[index]!, h: spans[index]! }
          const name = widget.title || widget.type
          return (
            <li
              key={widget.id}
              className="deck-widget pds-card"
              data-widget={widget.id}
              data-height={widget.height}
              data-style={widget.style}
              tabIndex={-1}
              hidden={!editing && heights[widget.id] === 0}
              data-dragging={drag?.id === widget.id || undefined}
              style={
                {
                  '--deck-column': `${box.x + 1} / span ${box.w}`,
                  '--deck-place': `${box.y + 1} / span ${box.h}`,
                } as CSSProperties
              }
            >
              {editing && (
                <WidgetTools
                  widget={widget}
                  name={name}
                  moveProps={handleProps(widget, 'move')}
                  onEdit={() => setOpened(widget)}
                />
              )}
              {widget.title && !ownTitles.has(widget.type) && (
                <Heading icon={widget.icon} colour={widget.colour}>
                  {widget.title}
                </Heading>
              )}
              <WidgetBody widget={widget} />
              {editing && (
                <button
                  {...handleProps(widget, 'resize')}
                  className="deck-handle deck-resize"
                  aria-label={`Resize ${name}. Use the arrow keys.`}
                  title="Resize"
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true" className="deck-icon">
                    <path d="M12 5 5 12M12 9.5 9.5 12" />
                  </svg>
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {opened && (
        <EditWidgetDialog widget={opened} dashboards={dashboards} onClose={() => setOpened(null)} />
      )}
    </>
  )
}

function WidgetBody({ widget }: { widget: Widget }) {
  const Component = widgetComponents[widget.type]
  return (
    <div className="deck-widget-body">
      <div className="deck-widget-content">
        {Component ? (
          <Boundary>
            <Component widget={widget} />
          </Boundary>
        ) : (
          <p className="pds-hint">This widget’s module is no longer part of the deck.</p>
        )}
      </div>
    </div>
  )
}

function WidgetTools({
  widget,
  name,
  moveProps,
  onEdit,
}: {
  widget: Widget
  name: string
  moveProps: object
  onEdit: () => void
}) {
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const remove = () =>
    run(async () => {
      await runCommand('widget_delete', { id: widget.id, version: widget.version })
      await refresh()
    })

  return (
    <>
      <div className="flex gap-1" role="group" aria-label={`Change ${name}`}>
        <button
          {...moveProps}
          className="deck-handle deck-move"
          aria-label={`Move ${name}. Use the arrow keys.`}
          title="Move"
        >
          <Move aria-hidden="true" className="deck-button-icon" />
        </button>
        <button
          type="button"
          className="deck-handle"
          aria-label={`Edit ${name}`}
          title="Edit"
          onClick={onEdit}
        >
          <Pencil aria-hidden="true" className="deck-button-icon" />
        </button>
        <button
          type="button"
          className="deck-handle"
          aria-label={`Delete ${name}`}
          title="Delete"
          disabled={busy}
          onClick={remove}
        >
          <Trash2 aria-hidden="true" className="deck-button-icon" />
        </button>
      </div>
      <ErrorMessage error={error} />
    </>
  )
}
