import { z } from 'zod'
import { defineWrite } from './define.js'
import { editTarget, needTarget } from './edit.js'
import { CommandError } from './errors.js'
import {
  checkOthers,
  checkRoom,
  findRecord,
  listRecords,
  type RecordType,
  type StoredRecord,
} from './store.js'

const MAX_DASHBOARDS = 20

const dashboardData = z.object({ name: z.string().trim().min(1).max(50) })
type DashboardData = z.infer<typeof dashboardData>

const ROOM = { max: MAX_DASHBOARDS, message: `A deck holds up to ${MAX_DASHBOARDS} dashboards.` }

export const dashboardType: RecordType<DashboardData> = {
  name: 'dashboard',
  table: 'dashboards',
  schema: dashboardData,
  title: ({ name }) => name,
  checkRestore: (db, back) => checkRoom(db, dashboardType, { ...ROOM, adding: back.length }),
  checkTrash: (db, ids) =>
    checkOthers(db, dashboardType, ids, { message: 'A deck needs at least one dashboard.' }),
}

export const dashboardSchema = dashboardData.extend({
  id: z.string(),
  version: z.number().int(),
})

const toDashboard = ({ id, version, data }: StoredRecord<DashboardData>) => ({
  id,
  version,
  ...data,
})

/** Oldest first, which is the order of the tabs on the page. */
export const readDashboards = async (db: D1Database) =>
  (await listRecords(db, dashboardType, 'live', MAX_DASHBOARDS)).reverse().map(toDashboard)

export const dashboardEdit = defineWrite({
  name: 'dashboard_edit',
  title: 'Add, rename or delete a dashboard',
  description:
    'Change the deck’s dashboards, such as Work or Weekend. A new one is empty: pass its id to widgets_add to fill it. Deleting moves it to the trash with its widgets, which come back with it. The last dashboard cannot be deleted.',
  input: z.object({
    ...editTarget('deck_overview'),
    name: dashboardData.shape.name.optional().describe('For add and update.'),
  }),
  output: z.object({ dashboard: dashboardSchema }),
  destructive: true,
  async prepare({ action, name, ...rest }, { db }, draft) {
    if (action !== 'delete' && name === undefined) {
      throw new CommandError('invalid_input', 'Give the dashboard a name.')
    }
    if (action === 'add') {
      await checkRoom(db, dashboardType, ROOM)
      return {
        summary: 'Added a dashboard',
        result: { dashboard: toDashboard(draft.create(dashboardType, { name: name! })) },
      }
    }
    const { id, version } = needTarget(rest)
    const before = await findRecord(db, dashboardType, id)
    if (action === 'update') {
      const after = draft.update(dashboardType, before, version, { name: name! })
      return { summary: 'Renamed a dashboard', result: { dashboard: toDashboard(after) } }
    }
    const after = draft.trash(dashboardType, before, version)
    await dashboardType.checkTrash!(db, [id])
    return { summary: 'Deleted a dashboard', result: { dashboard: toDashboard(after) } }
  },
})
