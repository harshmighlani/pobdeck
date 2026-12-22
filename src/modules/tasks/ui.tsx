import { ErrorMessage } from '../../app/action.js'
import { runCommand, type Widget } from '../../app/api.js'
import { useDeck, type ModuleUi } from '../../app/deck.js'
import { Stat } from '../../app/stat.js'
import { addDays } from '../../shared/dates.js'
import { TasksScreen } from './screen.js'
import { AddTask, columnName, TaskItems, useTaskEditor } from './task-items.js'
import { TaskResult } from './task-result.js'
import { addressOf, useTasks, type NewTask, type Task, type TaskList } from './tasks.js'

const SHOWN = 50

const lacks = (data: TaskList | null, category: string) =>
  data !== null && category !== '' && !data.categories.some(({ id }) => id === category)
const NoCategory = () => <p className="pds-hint">This category is no longer on the deck.</p>

function DueWidget({ widget }: { widget: Widget<{ days: number; category: string }> }) {
  const { today } = useDeck()
  const { days, category } = widget.settings
  const { data, error } = useTasks({
    dueBy: addDays(today, days),
    limit: SHOWN,
    ...(category && { category }),
  })
  if (lacks(data, category)) return <NoCategory />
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
  if (lacks(data, category)) return <NoCategory />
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
    <Stat href="#/tasks" label={`${data.counts[count] === 1 ? 'Task' : 'Tasks'} ${COUNTS[count]}`}>
      {data.counts[count].toLocaleString()}
    </Stat>
  )
}

export default {
  widgets: { tasks_due: DueWidget, tasks_column: ColumnWidget, tasks_count: CountWidget },
  screen: { name: 'tasks', title: 'Tasks', component: TasksScreen },
  results: { task: { label: 'Task', dialog: TaskResult } },
  async makeTask(title, notes) {
    const input = { tasks: [{ title, notes }] }
    const { tasks } = await runCommand<{ tasks: Task[] }>('tasks_add', input)
    return addressOf(tasks[0]!.id)
  },
  quickAdd: [
    {
      label: 'Add task',
      order: 1,
      maxLength: 200,
      add: (title) => runCommand('tasks_add', { tasks: [{ title }] }),
    },
  ],
} satisfies ModuleUi
