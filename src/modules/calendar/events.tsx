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
  from: string
  to: string
  today: string
  timeZone: string
  events: Shown[]
  more: boolean
  calendars: Feed[]
}

export function useCalendar(from: string, to: string) {
  const { data, ...rest } = useCommand<Listed>('calendar_list', { from, to })
  // While other days are on their way, the last ones must not be shown under the new dates.
  return { data: data?.from === from && data.to === to ? data : null, ...rest }
}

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

/**
 * The owner's date and time, such as 2026-12-22T14:05. It keeps up while the page is open. The date
 * is the calendar's own, even if the owner's day starts later than midnight.
 */
export function useClock(timeZone: string | undefined): string {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])
  // Swedish writes dates in the order that sorts.
  return new Date(now)
    .toLocaleString('sv-SE', {
      dateStyle: 'short',
      timeStyle: 'short',
      ...(timeZone && { timeZone }),
    })
    .replace(' ', 'T')
}

/** Whether something has ended. One that ends at 00:00 lasts to the end of its day. */
export const isOver = ({ endDate, time, endTime }: Shown, clock: string) =>
  time === '' || endTime === '00:00'
    ? `${endDate}T24:00` <= clock
    : `${endDate}T${endTime || time}` < clock

export const daysFrom = (first: string, count: number) =>
  Array.from({ length: count }, (_, index) => addDays(first, index))
