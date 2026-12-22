import { useState } from 'react'
import { ErrorMessage } from '../../app/action.js'
import { useDeck } from '../../app/deck.js'
import { Board } from './board.js'
import { SetupDialog } from './setup-dialog.js'
import { AddTask, TaskItems, useTaskEditor } from './task-items.js'
import { TaskResult } from './task-result.js'
import { MAX_OPEN, useTasks, type Task } from './tasks.js'

const DONE_SHOWN = 20
const VIEWS = [
  ['', 'List'],
  ['board', 'Board'],
] as const

export function TasksScreen({ path }: { path: string }) {
  const { today } = useDeck()
  const [chosen, setChosen] = useState('')
  const [settingUp, setSettingUp] = useState(false)
  const open = useTasks({ limit: MAX_OPEN })
  const category = open.data?.categories.some(({ id }) => id === chosen) ? chosen : null
  const done = useTasks({
    status: 'done',
    limit: DONE_SHOWN,
    ...(category !== null && { category }),
  })
  const { edit, dialog } = useTaskEditor(open.data)
  const error = <ErrorMessage error={open.error ?? done.error} />
  if (!open.data || !done.data) return error

  const { columns, categories } = open.data
  const tasks = open.data.tasks.filter((task) => category === null || task.category === category)

  return (
    <>
      {error}
      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Task views">
          <ul className="flex gap-1">
            {VIEWS.map(([view, label]) => (
              <li key={view}>
                <a
                  href={view ? `#/tasks/${view}` : '#/tasks'}
                  className="pds-button pds-button-sm deck-toggle"
                  aria-current={(path === 'board' ? 'board' : '') === view ? 'page' : undefined}
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        {categories.length > 0 && (
          <select
            className="pds-input deck-filter"
            aria-label="Category"
            value={category ?? ''}
            onChange={(event) => setChosen(event.target.value)}
          >
            <option value="">All categories</option>
            {categories.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          className="pds-button pds-button-sm pds-button-outline"
          onClick={() => setSettingUp(true)}
        >
          Columns and categories
        </button>
      </div>
      {path === 'board' ? (
        <Board
          columns={columns}
          categories={categories}
          tasks={[...tasks, ...done.data.tasks]}
          category={category}
          edit={edit}
        />
      ) : (
        <div className="pds-card pds-card-lg grid gap-6">
          <AddTask label="New task" start={{ category }} />
          {tasks.length === 0 && <p className="pds-hint">Nothing to do.</p>}
          {groupByDate(tasks, today).map(([title, group]) => (
            <section key={title} className="grid gap-3">
              <h2 className="pds-card-title">{title}</h2>
              <TaskItems tasks={group} categories={categories} edit={edit} />
            </section>
          ))}
          {done.data.tasks.length > 0 && (
            <details>
              <summary className="deck-summary">Recently done</summary>
              <div className="pt-3">
                <TaskItems tasks={done.data.tasks} categories={categories} edit={edit} />
              </div>
            </details>
          )}
        </div>
      )}
      {settingUp && (
        <SetupDialog
          columns={columns}
          categories={categories}
          onClose={() => setSettingUp(false)}
        />
      )}
      {dialog}
      {path !== '' && path !== 'board' && (
        <TaskResult key={path} id={path} onClose={() => (window.location.hash = '#/tasks')} />
      )}
    </>
  )
}

function groupByDate(tasks: Task[], today: string): [string, Task[]][] {
  const dated = tasks.filter(({ due }) => due !== null).sort((a, b) => a.due!.localeCompare(b.due!))
  const groups: [string, Task[]][] = [
    ['Overdue', dated.filter(({ due }) => due! < today)],
    ['Today', dated.filter(({ due }) => due === today)],
    ['Coming up', dated.filter(({ due }) => due! > today)],
    ['No date', tasks.filter(({ due }) => due === null)],
  ]
  return groups.filter(([, group]) => group.length > 0)
}
