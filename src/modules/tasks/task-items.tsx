import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand } from '../../app/api.js'
import { useDeck } from '../../app/deck.js'
import { TaskDialog } from './task-dialog.js'
import {
  describeDue,
  describeRepeat,
  PRIORITIES,
  updateTask,
  type Category,
  type Column,
  type NewTask,
  type Task,
  type TaskList,
} from './tasks.js'

/** Opens one task at a time for editing, from any list of them. */
export function useTaskEditor(data: Pick<TaskList, 'columns' | 'categories'> | null) {
  const [task, setTask] = useState<Task | null>(null)
  const dialog = task && data && (
    <TaskDialog
      task={task}
      columns={data.columns}
      categories={data.categories}
      onClose={() => setTask(null)}
    />
  )
  return { edit: setTask, dialog }
}

export function CategoryLabel({ category }: { category: Category }) {
  return (
    <span className="deck-category" data-colour={category.colour}>
      {category.name}
    </span>
  )
}

/** A task's tick box, title and details. `children` go at the end of the row. */
export function TaskItem({
  task,
  categories,
  edit,
  children,
}: {
  task: Task
  categories: Category[]
  edit: (task: Task) => void
  children?: ReactNode
}) {
  const { refresh, today } = useDeck()
  const { busy, error, run } = useAction()
  const category = categories.find(({ id }) => id === task.category)
  const ticked = task.subtasks.filter(({ done }) => done).length

  const tick = (done: boolean) =>
    run(async () => {
      await updateTask(task, { done })
      await refresh()
    })

  return (
    <div className="grid gap-1">
      <div className="flex items-start gap-2">
        <input
          type="checkbox"
          className="deck-checkbox"
          aria-label={`Done: ${task.title}`}
          checked={task.done}
          disabled={busy}
          onChange={(event) => void tick(event.target.checked)}
        />
        <div className="grid min-w-0 flex-1 gap-1">
          <button
            type="button"
            className={task.done ? 'deck-task-title line-through' : 'deck-task-title'}
            onClick={() => edit(task)}
          >
            {task.title}
          </button>
          <p className="pds-hint flex flex-wrap gap-x-3 gap-y-1 empty:hidden">
            {task.due && (
              <span className={!task.done && task.due < today ? 'deck-overdue' : undefined}>
                {!task.done && task.due < today && 'Overdue: '}
                {describeDue(task.due, today)}
              </span>
            )}
            {task.priority !== 'none' && <span>{PRIORITIES[task.priority]} priority</span>}
            {task.repeat && <span>{describeRepeat(task.repeat)}</span>}
            {task.subtasks.length > 0 && (
              <span>
                {ticked} of {task.subtasks.length} steps
              </span>
            )}
            {category && <CategoryLabel category={category} />}
          </p>
        </div>
        {children}
      </div>
      <ErrorMessage error={error} />
    </div>
  )
}

export function TaskItems({
  tasks,
  categories,
  edit,
}: {
  tasks: Task[]
  categories: Category[]
  edit: (task: Task) => void
}) {
  return (
    <ul className="grid gap-3">
      {tasks.map((task) => (
        <li key={task.id}>
          <TaskItem task={task} categories={categories} edit={edit} />
        </li>
      ))}
    </ul>
  )
}

export function AddTask({ label, start }: { label: string; start: NewTask }) {
  const id = useId()
  const { refresh } = useDeck()
  const [title, setTitle] = useState('')
  const { busy, error, run } = useAction()

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(async () => {
      await runCommand('tasks_add', { tasks: [{ title, ...start }] })
      setTitle('')
      await refresh()
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-2">
      <div className="flex gap-2">
        <input
          id={id}
          className="pds-input"
          aria-label={label}
          placeholder={label}
          maxLength={200}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <button
          type="submit"
          className="pds-button pds-button-outline"
          disabled={busy || !title.trim()}
        >
          Add
        </button>
      </div>
      <ErrorMessage error={error} />
    </form>
  )
}

export const columnName = (columns: Column[], id: string) =>
  columns.find((column) => column.id === id)?.name
