import { z } from 'zod'
import { anyRecord, defineModule } from '../../worker/modules.js'
import { calendarList, EVENT, eventsEdit } from './commands.js'
import { FEED, feedEdit, feedMarker, readFeeds, refreshNext } from './feeds.js'

export default defineModule({
  name: 'calendar',
  title: 'Calendar',
  recordTypes: [anyRecord(EVENT), anyRecord(FEED)],
  commands: [calendarList, eventsEdit, feedEdit],
  widgets: [
    {
      type: 'calendar_today',
      title: 'Today',
      description:
        'What is on today, from the owner’s own events and the calendars they follow. It keeps itself up to date. Prefer it to an agenda widget, which an agent has to fill in.',
      size: { w: 4, h: 5 },
      settings: z.strictObject({}),
    },
    {
      type: 'calendar_next',
      title: 'Next up',
      description:
        'The next few events, by day, leaving out those that have ended. It keeps itself up to date.',
      size: { w: 4, h: 6 },
      settings: z.strictObject({
        days: z.number().int().min(1).max(90).default(14).meta({ title: 'Days to look ahead' }),
        count: z.number().int().min(1).max(30).default(6).meta({ title: 'How many to show' }),
      }),
    },
    {
      type: 'calendar_month',
      title: 'Month',
      description: 'This month as a small calendar, with a dot for each event.',
      size: { w: 4, h: 6 },
      settings: z.strictObject({}),
    },
  ],
  changeMarker: feedMarker,
  scheduled: ({ db, now }) => refreshNext(db, now),
  /** The page reads this often, so it leaves out the events. */
  async overview({ db }) {
    const feeds = await readFeeds(db, false)
    return {
      readWith: 'calendar_list',
      calendars: feeds.map(({ feed, changedAt }) => ({
        name: feed.name,
        error: feed.error,
        changedAt,
      })),
    }
  },
})
