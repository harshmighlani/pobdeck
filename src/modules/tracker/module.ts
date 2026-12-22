import { z } from 'zod'
import { OPEN_STATUSES } from '../../shared/tracker.js'
import { anyRecord, defineModule } from '../../worker/modules.js'
import { itemType, trackerDelete, trackerList, trackerOverview, trackerSave } from './commands.js'

export default defineModule({
  name: 'tracker',
  title: 'Tracker',
  recordTypes: [anyRecord(itemType)],
  commands: [trackerList, trackerSave, trackerDelete],
  widgets: [
    {
      type: 'tracker_attention',
      title: 'Needs your attention',
      description:
        'A banner that says how many tracked items need the owner, and names them. It is bright, so put it at the top, at full width. Its title is not shown.',
      size: { w: 12, h: 2 },
      settings: z.strictObject({}),
      label: () => 'Needs your attention',
    },
    {
      type: 'tracker_filter',
      title: 'Tracked items filter',
      description:
        'A row of buttons that filters every tracker_items widget on the same dashboard by status, with a count on each. Widgets with nothing to show disappear until the filter changes. It only changes what the owner sees at the time. Put one above those widgets, under the tracker_attention banner if there is one, and at full width. Its title is not shown.',
      size: { w: 12, h: 2 },
      style: 'plain',
      settings: z.strictObject({}),
      label: () => 'Tracked items filter',
    },
    {
      type: 'tracker_items',
      title: 'Tracked items',
      description:
        'The things agents are following for the owner. Without a group, it shows a column for each, which needs at least 8 columns. With one, it shows that group’s name, icon and count, so it needs no title.',
      size: { w: 6, h: 8 },
      settings: z.strictObject({
        status: z
          .enum(['open', ...OPEN_STATUSES])
          .default('open')
          .meta({
            title: 'Status',
            labels: {
              open: 'All',
              needs_you: 'Needs you',
              watching: 'Watching',
              waiting: 'Waiting',
            },
          }),
        group: z
          .string()
          .max(50)
          .default('')
          .describe('A group’s name, or empty for all.')
          .meta({ title: 'Group', optionsFrom: { command: 'tracker_list', list: 'groups' } }),
      }),
      label: () => 'Tracked items',
    },
  ],
  overview: ({ db }) => trackerOverview(db),
})
