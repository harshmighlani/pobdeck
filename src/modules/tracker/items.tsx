import { runCommand, type Actor } from '../../app/api.js'
import { useCommand } from '../../app/deck.js'
import { ColourLabel } from '../../app/fields.js'
import type { LabelColour } from '../../shared/colours.js'
import type { OPEN_STATUSES, Status } from '../../shared/tracker.js'

export interface ItemFields {
  title: string
  group: string
  status: Status
  headline: string
  details: string
  source: string
  url: string
  date: string | null
  request: string
}
export interface Item extends ItemFields {
  id: string
  version: number
  updatedAt: string
  updatedBy: Actor
}
export interface TrackerData {
  today: string
  counts: Record<(typeof OPEN_STATUSES)[number], number>
  groups: { id: string; name: string }[]
  items: Item[]
}

export const MAX_OPEN = 200
export const useTracker = (input: object) => useCommand<TrackerData>('tracker_list', input)

export const saveItem = (values: Partial<ItemFields> & { id?: string; version?: number }) =>
  runCommand('tracker_save', { items: [values] })

export const STATUS_NAMES: Record<Status, string> = {
  needs_you: 'Needs you',
  watching: 'Watching',
  waiting: 'Waiting',
  done: 'Done',
}
const STATUS_COLOURS: Record<Status, LabelColour> = {
  needs_you: 'amber',
  watching: 'green',
  waiting: 'blue',
  done: 'grey',
}

export function StatusLabel({ status }: { status: Status }) {
  return <ColourLabel colour={STATUS_COLOURS[status]}>{STATUS_NAMES[status]}</ColourLabel>
}
