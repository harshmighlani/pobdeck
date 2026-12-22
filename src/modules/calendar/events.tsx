import { useEffect, useState } from 'react'
import { useCommand } from '../../app/deck.js'
import type { AgendaItem } from '../../app/agenda.js'
import { datePart } from '../../app/times.js'
import type { LabelColour } from '../../shared/colours.js'
import { addDays } from '../../shared/dates.js'

/** One time that an event happens. */
export interface Shown {
  /** Null if it is from a feed. */
  id: string | null
  version: number | null
  calendar: string | null
  colour: LabelColour
  title: string
  date: string
  endDate: string
  time: string
  endTime: string
  place: string
  note: string
  repeats: boolean
}

export interface Feed {
  id: string
  version: number
  name: string
  colour: LabelColour
  checkedAt: string
  error: string | null
}

export interface Listed {
  today: string
  timeZone: string
  events: Shown[]
  more: boolean
  calendars: Feed[]
}

export const useCalendar = (from: string, to: string) =>
  useCommand<Listed>('calendar_list', { from, to })

/** The events on one day, in order. Ones that carry on from the day before come first. */
export const onDay = (events: Shown[], day: string) =>
  events
    .filter(({ date, endDate }) => date <= day && endDate >= day)
    .sort((a, b) => (a.date < day ? '' : a.time).localeCompare(b.date < day ? '' : b.time))

export const keyOf = ({ id, calendar, title, date, time }: Shown) =>
  [id ?? calendar, date, time, title].join(' ')

/** For an agenda that starts on `first`, where something already going on is listed. */
export function toItem(
  event: Shown,
  first: string,
  calendars: Feed[],
  onOpen?: (event: Shown) => void,
): AgendaItem {
  const { title, date, endDate, place, colour, calendar } = event
  const until = endDate > date && `until ${datePart(endDate, { day: 'numeric', month: 'short' })}`
  const from = calendars.find(({ id }) => id === calendar)?.name
  const day = date < first ? first : date
  return {
    key: keyOf(event),
    title,
    date: day,
    time: date < first ? '' : event.time,
    // The end of a long event is on another day, which `until` gives.
    endTime: until ? '' : event.endTime,
    note: [until, place.split('\n')[0], from].filter(Boolean).join(' · '),
    colour,
    ...(onOpen && { onOpen: () => onOpen(event) }),
  }
}

/** The time on the owner's clock, such as 14:05. It keeps up while the page is open. */
export function useClock(timeZone: string | undefined): string {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])
  return new Date(now).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    ...(timeZone && { timeZone }),
  })
}

/** Whether something today has ended. */
export const isOver = ({ endDate, time, endTime }: Shown, today: string, clock: string) =>
  time !== '' && endDate === today && (endTime || time) < clock && endTime !== '00:00'

export const daysFrom = (first: string, count: number) =>
  Array.from({ length: count }, (_, index) => addDays(first, index))
