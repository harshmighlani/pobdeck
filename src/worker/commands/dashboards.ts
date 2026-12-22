import { z } from 'zod'
import { defineWrite } from './define.js'
import { CommandError } from './errors.js'
import { findRecord, listRecords, type RecordType, type StoredRecord } from './store.js'

const MAX_DASHBOARDS = 20

const dashboardData = z.object({ name: z.string().trim().min(1).max(50) })
type DashboardData = z.infer<typeof dashboardData>

async function checkRoom(db: D1Database) {
  if ((await readDashboards(db)).length >= MAX_DASHBOARDS) {
    throw new CommandError('conflict', `A deck holds up to ${MAX_DASHBOARDS} dashboards.`)
  }
}

export const dashboardType: RecordType<DashboardData> = {
  name: 'dashboard',
  table: 'dashboards',
  schema: dashboardData,
  title: ({ name }) => name,
  checkRestore: checkRoom,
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

export const dashboardAdd = defineWrite({
  name: 'dashboard_add',
  title: 'Add a dashboard',
  description:
    'Add an empty dashboard, such as Work or Weekend. Then pass its id to widgets_add to fill it.',
  input: dashboardData,
  output: z.object({ dashboard: dashboardSchema }),
  destructive: false,
  async prepare(data, { db }, draft) {
    await checkRoom(db)
    return {
      summary: 'Added a dashboard',
      result: { dashboard: toDashboard(draft.create(dashboardType, data)) },
    }
  },
})

const target = {
  id: z.string().min(1).max(100).describe('The id of the dashboard.'),
  version: z.number().int().min(1).describe('The version you last read.'),
}

export const dashboardRename = defineWrite({
  name: 'dashboard_rename',
  title: 'Rename a dashboard',
  description: 'Rename one dashboard. Read it with deck_overview first and pass its version.',
  input: dashboardData.extend(target),
  output: z.object({ dashboard: dashboardSchema }),
  destructive: true,
  async prepare({ id, version, name }, { db }, draft) {
    const before = await findRecord(db, dashboardType, id)
    return {
      summary: 'Renamed a dashboard',
      result: { dashboard: toDashboard(draft.update(dashboardType, before, version, { name })) },
    }
  },
})

export const dashboardDelete = defineWrite({
  name: 'dashboard_delete',
  title: 'Delete a dashboard',
  description:
    'Move one dashboard to the trash. Its widgets go with it, and come back if it is restored with undo or trash_restore. The last dashboard cannot be deleted.',
  input: z.object(target),
  output: z.object({ id: z.string() }),
  destructive: true,
  async prepare({ id, version }, { db }, draft) {
    const [before, dashboards] = await Promise.all([
      findRecord(db, dashboardType, id),
      readDashboards(db),
    ])
    draft.trash(dashboardType, before, version)
    if (dashboards.length === 1) {
      throw new CommandError('conflict', 'A deck needs at least one dashboard.')
    }
    return { summary: 'Deleted a dashboard', result: { id } }
  },
})
