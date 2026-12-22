import { DONE } from './limits.js'
import { ErrorMessage } from '../../app/action.js'
import { Dialog } from '../../app/dialog.js'
import { LoadRecord } from '../../app/record.js'
import { TaskDialog } from './task-dialog.js'
import { useTasks, type Task } from './tasks.js'

/** One task by its id, from search or from a link. */
export function TaskResult({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error } = useTasks({ limit: 1 })
  if (!data) {
    return error === null ? null : (
      <Dialog title="Task" onClose={onClose}>
        {() => <ErrorMessage error={error} />}
      </Dialog>
    )
  }
  const { columns, categories } = data
  const has = (list: { id: string }[], id: string | null) => list.some((item) => item.id === id)
  return (
    <LoadRecord<Task> type="task" id={id} onClose={onClose}>
      {(task) => (
        <TaskDialog
          // A task whose column or category is in the trash shows without it, as it does in lists.
          task={{
            ...task,
            column: has(columns, task.column) ? task.column : columns.find(({ done }) => !done)!.id,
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
