import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { useDeck } from '../../app/deck.js'
import { AddTask, TaskItem } from './task-items.js'
import { updateTask, type Category, type Column, type Task } from './tasks.js'

interface Place {
  column: string
  /** The task to go above, or null for the bottom. */
  before: string | null
}

/**
 * Drag a task with a mouse, or move it with the arrow keys from its handle. On a touch screen,
 * open the task and choose its column.
 */
export function Board({
  columns,
  categories,
  tasks,
  category,
  edit,
}: {
  columns: Column[]
  categories: Category[]
  tasks: Task[]
  category: string | null
  edit: (task: Task) => void
}) {
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const [dragged, setDragged] = useState<Task | null>(null)
  const [target, setTarget] = useState<Place | null>(null)
  const board = useRef<HTMLDivElement>(null)
  // A task that changes column is drawn afresh, which would lose keyboard focus.
  const moved = useRef<Task | null>(null)

  useEffect(() => {
    const before = moved.current
    const after = tasks.find(({ id }) => id === before?.id)
    if (!before || !after || after.version === before.version) return
    board.current?.querySelector<HTMLElement>(`[data-handle="${after.id}"]`)?.focus()
    moved.current = null
  }, [tasks])

  const inColumn = (id: string) => tasks.filter(({ column }) => column === id)

  const move = (task: Task, { column, before }: Place) =>
    run(async () => {
      await updateTask(task, { column, before })
      await refresh()
    })

  function onKeyDown(event: KeyboardEvent, task: Task) {
    const place = keyboardPlace(event.key, task)
    if (!event.key.startsWith('Arrow')) return
    event.preventDefault()
    if (!place || busy) return
    moved.current = task
    void move(task, place)
  }

  function keyboardPlace(key: string, task: Task): Place | null {
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      const index = columns.findIndex(({ id }) => id === task.column)
      const next = columns[index + (key === 'ArrowLeft' ? -1 : 1)]
      return next ? { column: next.id, before: null } : null
    }
    // Done tasks stay in the order they were done.
    if (task.done) return null
    const others = inColumn(task.column)
    const index = others.findIndex(({ id }) => id === task.id)
    if (key === 'ArrowUp' && index > 0) {
      return { column: task.column, before: others[index - 1]!.id }
    }
    if (key === 'ArrowDown' && index < others.length - 1) {
      return { column: task.column, before: others[index + 2]?.id ?? null }
    }
    return null
  }

  function onDragOver(event: DragEvent, place: Place) {
    if (!dragged) return
    event.preventDefault()
    event.stopPropagation()
    if (target?.column !== place.column || target.before !== place.before) setTarget(place)
  }

  function onDrop(event: DragEvent) {
    event.preventDefault()
    if (dragged && target && target.before !== dragged.id) {
      const stays = dragged.done && target.column === dragged.column
      if (!stays) void move(dragged, target)
    }
    setDragged(null)
    setTarget(null)
  }

  return (
    <div className="grid gap-4">
      <ErrorMessage error={error} />
      <div ref={board} className="deck-board">
        {columns.map((column) => {
          const items = inColumn(column.id)
          return (
            <section
              key={column.id}
              className="deck-board-column"
              aria-label={column.name}
              data-target={(target?.column === column.id && target.before === null) || undefined}
              onDragOver={(event) => onDragOver(event, { column: column.id, before: null })}
              onDrop={onDrop}
            >
              <h2 className="pds-label flex justify-between gap-2">
                {column.name}
                {!column.done && <span className="pds-hint">{items.length}</span>}
              </h2>
              <ul className="grid gap-2">
                {items.map((task) => (
                  <li
                    key={task.id}
                    className="deck-board-task"
                    draggable
                    data-dragging={dragged?.id === task.id || undefined}
                    data-target={target?.before === task.id || undefined}
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = 'move'
                      // Firefox only starts a drag that carries something.
                      event.dataTransfer.setData('text/plain', task.title)
                      setDragged(task)
                    }}
                    onDragEnd={() => {
                      setDragged(null)
                      setTarget(null)
                    }}
                    onDragOver={(event) =>
                      onDragOver(event, {
                        column: column.id,
                        before: column.done ? null : task.id,
                      })
                    }
                  >
                    <TaskItem task={task} categories={categories} edit={edit}>
                      <button
                        type="button"
                        className="deck-handle deck-board-handle"
                        data-handle={task.id}
                        aria-label={`Move ${task.title} with the arrow keys`}
                        onKeyDown={(event) => onKeyDown(event, task)}
                      >
                        <svg className="deck-icon" viewBox="0 0 16 16" aria-hidden="true">
                          <path
                            d="M5 3v.01M5 8v.01M5 13v.01M11 3v.01M11 8v.01M11 13v.01"
                            strokeWidth="2"
                          />
                        </svg>
                      </button>
                    </TaskItem>
                  </li>
                ))}
              </ul>
              {!column.done && (
                <AddTask label={`Add to ${column.name}`} start={{ column: column.id, category }} />
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
