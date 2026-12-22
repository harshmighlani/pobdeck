import { ErrorMessage } from '../../app/action.js'
import { runCommand, type Widget } from '../../app/api.js'
import { useDeck, type ModuleUi } from '../../app/deck.js'
import { LoadRecord } from '../../app/record.js'
import { addDays } from '../../shared/dates.js'
import { TasksScreen } from './screen.js'
import { TaskDialog } from './task-dialog.js'
import { AddTask, columnName, TaskItems, useTaskEditor } from './task-items.js'
import { DONE, useTasks, type NewTask, type Task, type TaskList } from './tasks.js'

const SHOWN = 50

function DueWidget({ widget }: { widget: Widget<{ days: number; category: string }> }) {
  const { today } = useDeck()
  const { days, category } = widget.settings
  const { data, error } = useTasks({
    dueBy: addDays(today, days),
    limit: SHOWN,
    ...(category && { category }),
  })
  return (
    <TasksWidget
      data={data}
      error={error}
      label="Add for today"
      start={{ due: today, category: category || null }}
      empty={days === 0 ? 'Nothing due today.' : `Nothing due in the next ${days} days.`}
    />
  )
}

function ColumnWidget({ widget }: { widget: Widget<{ column: string; category: string }> }) {
  const { column, category } = widget.settings
  const { data, error } = useTasks({
    column,
    status: column === 'done' ? 'done' : 'open',
    limit: SHOWN,
    ...(category && { category }),
  })
  const name = data && columnName(data.columns, column)
  if (data && !name) return <p className="pds-hint">This column is no longer on the board.</p>
  return (
    <TasksWidget
      data={data}
      error={error}
      label={`Add to ${name}`}
      start={column === 'done' ? null : { column, category: category || null }}
      empty={`Nothing in ${name}.`}
    />
  )
}

function TasksWidget({
  data,
  error,
  label,
  start,
  empty,
}: {
  data: TaskList | null
  error: string | null
  label: string
  /** Null if tasks cannot be added here. */
  start: NewTask | null
  empty: string
}) {
  const { edit, dialog } = useTaskEditor(data)
  return (
    <div className="grid gap-4">
      <ErrorMessage error={error} />
      {data && (
        <>
          {data.tasks.length === 0 && <p className="pds-hint">{empty}</p>}
          <TaskItems tasks={data.tasks} categories={data.categories} edit={edit} />
          {data.total > data.tasks.length && (
            <p className="pds-hint">
              Showing {data.tasks.length} of {data.total} tasks.
            </p>
          )}
          {start && <AddTask label={label} start={start} />}
        </>
      )}
      {dialog}
    </div>
  )
}

const COUNTS: Record<keyof TaskList['counts'], string> = {
  open: 'open',
  overdue: 'overdue',
  today: 'due today',
  doneToday: 'done today',
}

function CountWidget({ widget }: { widget: Widget<{ count: keyof typeof COUNTS }> }) {
  const { count } = widget.settings
  const { data, error } = useTasks({ limit: 1 })
  if (!data) return <ErrorMessage error={error} />
  return (
    <a href="#/tasks" className="deck-count">
      <span className="pds-metric">{data.counts[count].toLocaleString()}</span>
      <span className="pds-hint">
        {data.counts[count] === 1 ? 'task' : 'tasks'} {COUNTS[count]}
      </span>
    </a>
  )
}

function TaskResult({ id, onClose }: { id: string; onClose: () => void }) {
  const { data } = useTasks({ limit: 1 })
  if (!data) return null
  const { columns, categories } = data
  const has = (list: { id: string }[], id: string | null) => list.some((item) => item.id === id)
  return (
    <LoadRecord<Task> type="task" id={id} onClose={onClose}>
      {(task) => (
        <TaskDialog
          // A task whose column or category is in the trash shows without it, as it does in lists.
          task={{
            ...task,
            column: has(columns, task.column) ? task.column : columns[0]!.id,
            category: has(categories, task.category) ? task.category : null,
            done: task.column === DONE,
          }}
          columns={columns}
          categories={categories}
          onClose={onClose}
        />
      )}
    </LoadRecord>
  )
}

export default {
  widgets: { tasks_due: DueWidget, tasks_column: ColumnWidget, tasks_count: CountWidget },
  screen: { name: 'tasks', title: 'Tasks', component: TasksScreen },
  results: { task: { label: 'Task', dialog: TaskResult } },
  quickAdd: [
    {
      label: 'Add task',
      order: 1,
      maxLength: 200,
      add: (title) => runCommand('tasks_add', { tasks: [{ title }] }),
    },
  ],
} satisfies ModuleUi
