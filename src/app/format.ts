import { daysBetween } from '../shared/dates.js'
import type { Actor } from './api.js'

export const describe = (actor: Actor) =>
  actor.via === 'mcp' ? `${actor.client ?? 'An agent'}, for ${actor.name}` : actor.name

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

const NEAR_DAYS = 6
const format = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { ...options, timeZone: 'UTC' })

/** A date as people say it: today, tomorrow, a weekday if it is close, or the day and month. */
export function describeDate(date: string, today: string): string {
  const days = daysBetween(today, date)
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days === -1) return 'Yesterday'
  if (days > 1 && days <= NEAR_DAYS) return format(date, { weekday: 'long' })
  const year = date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric'
  return format(date, { day: 'numeric', month: 'short', year })
}
