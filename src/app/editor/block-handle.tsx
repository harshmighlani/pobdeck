import { NodeSelection } from '@tiptap/pm/state'
import type { Editor } from '@tiptap/react'
import { GripVertical } from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { Menu, type MenuItem } from '../menu.js'
import {
  blockAround,
  canBeTask,
  canMove,
  canTurn,
  deleteBlock,
  duplicateBlock,
  KINDS,
  moveBlock,
  turnInto,
  type Kind,
} from './block-actions.js'

/** Makes a task of the tick box at a position. */
export type ToTask = (from: number) => void

/** What can be done with a whole block, from its handle or from the toolbar. */
export function blockItems(editor: Editor, from: number, toTask?: ToTask): MenuItem[] {
  const { doc } = editor.state
  if (!doc.nodeAt(from)) return []
  const act = (action: () => unknown) => () => {
    editor.commands.focus(undefined, { scrollIntoView: false })
    action()
  }
  return [
    ...(canMove(doc, from, -1)
      ? [{ label: 'Move up', hint: 'Alt+Shift+↑', run: act(() => moveBlock(editor, from, -1)) }]
      : []),
    ...(canMove(doc, from, 1)
      ? [{ label: 'Move down', hint: 'Alt+Shift+↓', run: act(() => moveBlock(editor, from, 1)) }]
      : []),
    ...(toTask && canBeTask(doc, from)
      ? [{ label: 'Make a task of this', run: () => toTask(from) }]
      : []),
    { label: 'Duplicate', run: act(() => duplicateBlock(editor, from)) },
    { label: 'Delete', destructive: true, run: act(() => deleteBlock(editor, from)) },
    ...(canTurn(doc, from)
      ? Object.entries(KINDS).map(([kind, label]) => ({
          group: 'Turn into',
          label,
          run: act(() => turnInto(editor, from, kind as Kind)),
        }))
      : []),
  ]
}

/** Room beside the text where the handle is, in pixels. */
const GUTTER = 48

/** A handle beside the block under the mouse, to drag it by or to open its menu. */
export function BlockHandle({ editor, toTask }: { editor: Editor; toTask?: ToTask | undefined }) {
  const [at, setAt] = useState<{ from: number; top: number } | null>(null)
  const open = useRef(false)

  useEffect(() => {
    let frame = 0
    const look = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || open.current || event.buttons > 0) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (editor.isDestroyed) return
        const { view } = editor
        const box = view.dom.getBoundingClientRect()
        const { clientX: x, clientY: y } = event
        if (x < box.left - GUTTER || x > box.right || y < box.top || y > box.bottom) {
          return setAt(null)
        }
        const left = Math.min(Math.max(x, box.left + GUTTER), box.right - 4)
        const found = view.posAtCoords({ left, top: y })
        const from = found && blockAround(view.state.doc, found.pos)
        const element = from === null ? null : view.nodeDOM(from)
        if (from === null || !(element instanceof HTMLElement)) return
        const { top } = element.getBoundingClientRect()
        setAt({ from, top: top - box.top })
      })
    }
    const hide = () => {
      if (!open.current) setAt(null)
    }
    window.addEventListener('pointermove', look)
    // Positions change as the text does.
    editor.on('update', hide)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', look)
      editor.off('update', hide)
    }
  }, [editor])

  function drag(event: DragEvent) {
    if (!at) return
    const { view } = editor
    const selection = NodeSelection.create(view.state.doc, at.from)
    view.dispatch(view.state.tr.setSelection(selection))
    const slice = selection.content()
    const { dom, text } = view.serializeForClipboard(slice)
    event.dataTransfer.clearData()
    event.dataTransfer.setData('text/html', dom.innerHTML)
    event.dataTransfer.setData('text/plain', text)
    event.dataTransfer.effectAllowed = 'move'
    const element = view.nodeDOM(at.from)
    if (element instanceof HTMLElement) event.dataTransfer.setDragImage(element, 0, 0)
    view.dragging = { slice, move: true }
  }

  if (!at) return null
  return (
    <div
      className="deck-block-handle"
      ref={(element) => element?.style.setProperty('top', `${at.top}px`)}
      draggable
      onDragStart={drag}
      onDragEnd={() => {
        editor.view.dragging = null
        setAt(null)
      }}
    >
      <Menu
        label="Move or change this block"
        className="deck-grip"
        items={blockItems(editor, at.from, toTask)}
        onToggle={(isOpen) => {
          open.current = isOpen
        }}
      >
        <GripVertical aria-hidden="true" />
      </Menu>
    </div>
  )
}
