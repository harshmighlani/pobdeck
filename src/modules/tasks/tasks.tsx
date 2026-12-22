import { runCommand } from '../../app/api.js'
import { useCommand } from '../../app/deck.js'
import { daysBetween, type Unit, type Weekday } from '../../shared/dates.js'

export const DONE = 'done'
export const MAX_OPEN = 1000

export type Priority = 'none' | 'low' | 'medium' | 'high'
export const PRIORITIES: Record<Priority, string> = {
  none: 'None',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
}
export type CategoryColour = 'grey' | 'blue' | 'green' | 'amber' | 'red'
export const COLOURS: Record<CategoryColour, string> = {
  grey: 'Grey',
  blue: 'Blue',
  green: 'Green',
  amber: 'Amber',
  red: 'Red',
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
  colour: CategoryColour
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

export const useTasks = (input: object) => useCommand<TaskList>('tasks_list', input)

export const updateTask = ({ id, version }: Task, values: object) =>
  runCommand('tasks_update', { tasks: [{ id, version, ...values }] })

const NEAR_DAYS = 6
const format = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { ...options, timeZone: 'UTC' })

export function describeDue(due: string, today: string): string {
  const days = daysBetween(today, due)
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days === -1) return 'Yesterday'
  if (days > 1 && days <= NEAR_DAYS) return format(due, { weekday: 'long' })
  const year = due.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric'
  return format(due, { day: 'numeric', month: 'short', year })
}

export const describeRepeat = ({ every, unit }: TaskRepeat) =>
  every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`
