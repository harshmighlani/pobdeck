import { runCommand } from '../../app/api.js'
import { useCommand } from '../../app/deck.js'
import type { LabelColour } from '../../shared/colours.js'
import type { Unit, Weekday } from '../../shared/dates.js'

export const DONE = 'done'
export const MAX_OPEN = 1000

export type Priority = 'none' | 'low' | 'medium' | 'high'
export const PRIORITIES: Record<Priority, string> = {
  none: 'None',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
}
export interface Subtask {
  text: string
  done: boolean
}
export interface TaskRepeat {
  every: number
  unit: Unit
  weekdays: Weekday[]
}
export interface Task {
  id: string
  version: number
  title: string
  notes: string
  column: string
  category: string | null
  due: string | null
  priority: Priority
  subtasks: Subtask[]
  repeat: TaskRepeat | null
  done: boolean
}
export interface Column {
  id: string
  version: number
  name: string
  done: boolean
}
export interface Category {
  id: string
  version: number
  name: string
  colour: LabelColour
}
export interface TaskList {
  today: string
  counts: { open: number; overdue: number; today: number; doneToday: number }
  columns: Column[]
  categories: Category[]
  total: number
  tasks: Task[]
}
/** What a new task starts with. */
export type NewTask = Partial<Pick<Task, 'column' | 'category' | 'due'>>

/** Opens one task over the list of them. */
export const addressOf = (id: string) => `#/tasks/${id}`

export const useTasks = (input: object) => useCommand<TaskList>('tasks_list', input)

export const updateTask = ({ id, version }: Task, values: object) =>
  runCommand('tasks_update', { tasks: [{ id, version, ...values }] })

export const describeRepeat = ({ every, unit }: TaskRepeat) =>
  every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`
