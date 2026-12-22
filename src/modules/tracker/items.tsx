import { runCommand, type Actor } from '../../app/api.js'
import { useCommand } from '../../app/deck.js'
import { Pill } from '../../app/icons.js'
import type { LabelColour } from '../../shared/colours.js'
import type { IconName } from '../../shared/icons.js'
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

const STATUS_ICONS: Record<Status, IconName> = {
  needs_you: 'alert',
  watching: 'eye',
  waiting: 'clock',
  done: 'check',
}

/** Groups are free text, so these are the usual names. Others get a plain tag. */
const GROUP_LOOKS: Record<string, { icon: IconName; colour: LabelColour }> = {
  home: { icon: 'home', colour: 'teal' },
  house: { icon: 'home', colour: 'teal' },
  family: { icon: 'family', colour: 'pink' },
  friends: { icon: 'family', colour: 'pink' },
  work: { icon: 'work', colour: 'violet' },
  money: { icon: 'money', colour: 'grey' },
  finance: { icon: 'money', colour: 'grey' },
  fun: { icon: 'fun', colour: 'teal' },
  health: { icon: 'health', colour: 'pink' },
  fitness: { icon: 'fitness', colour: 'pink' },
  food: { icon: 'food', colour: 'pink' },
  travel: { icon: 'travel', colour: 'violet' },
  car: { icon: 'car', colour: 'grey' },
  shopping: { icon: 'shopping', colour: 'pink' },
  deliveries: { icon: 'parcel', colour: 'pink' },
  pets: { icon: 'pet', colour: 'pink' },
  garden: { icon: 'garden', colour: 'teal' },
  tech: { icon: 'device', colour: 'violet' },
}
export const groupLook = (group: string) =>
  GROUP_LOOKS[group.toLowerCase()] ?? { icon: 'tag' as const, colour: 'grey' as const }

export function StatusLabel({ status }: { status: Status }) {
  return (
    <Pill colour={STATUS_COLOURS[status]} icon={STATUS_ICONS[status]}>
      {STATUS_NAMES[status]}
    </Pill>
  )
}
