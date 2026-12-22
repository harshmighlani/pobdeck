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
      description: 'A banner that says how many tracked items need the owner, and names them.',
      size: { w: 12, h: 2 },
      settings: z.strictObject({}),
      label: () => 'Needs your attention',
    },
    {
      type: 'tracker_items',
      title: 'Tracked items',
      description:
        'The things agents are following for the owner, by group. Can show one status or group.',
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
