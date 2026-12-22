import { z } from 'zod'
import {
  COLUMNS,
  findSpace,
  MAX_HEIGHT,
  MIN_SIZE,
  phoneLayout,
  settle,
  type Layout,
  type Placed,
} from '../../shared/grid.js'
import { LABEL_COLOURS } from '../../shared/colours.js'
import { ICON_NAMES } from '../../shared/icons.js'
import { HEIGHTS, STYLES, type Height } from '../../shared/look.js'
import { findWidgetType, widgetTypes } from '../registry.js'
import { dashboardSchema, dashboardType, readDashboards } from './dashboards.js'
import { defineRead, defineWrite } from './define.js'
import { CommandError } from './errors.js'
import { orNull } from './nullable.js'
import {
  type Draft,
  findRecord,
  findRecords,
  listRecords,
  recordFields,
  type RecordType,
  type StoredRecord,
} from './store.js'

const MAX_WIDGETS = 100
// Every dashboard's widgets are read together.
const MAX_ALL_WIDGETS = 2000

const position = z
  .object({
    x: z
      .number()
      .int()
      .min(0)
      .max(COLUMNS.desktop - MIN_SIZE)
      .describe('Column of the left edge.'),
    y: z.number().int().min(0).max(1000).describe('Row of the top edge.'),
    w: z.number().int().min(MIN_SIZE).max(COLUMNS.desktop).describe('Width in columns.'),
    h: z.number().int().min(MIN_SIZE).max(MAX_HEIGHT).describe('Height in rows, about 5rem each.'),
  })
  .refine(({ x, w }) => x + w <= COLUMNS.desktop, `x plus w must be ${COLUMNS.desktop} or less.`)

const settings = z.record(z.string(), z.unknown())
const title = z.string().trim().max(100)

const height = z
  .enum(HEIGHTS)
  .describe(
    'fit makes it as tall as its content, and its height in rows is then only a guess. fixed uses the height in rows, and scrolls.',
  )
const style = z
  .enum(STYLES)
  .describe('card is a box. highlight is a coloured box, for one or two. plain has no box.')
const icon = z
  .enum(ICON_NAMES, `Choose an icon: ${ICON_NAMES.join(', ')}.`)
  .describe('Shown beside the title.')
const colour = z.enum(LABEL_COLOURS).describe('The colour of its icon.')

/** What a tool can set. */
const look = {
  height: height.optional(),
  style: style.optional(),
  icon: orNull(icon).optional(),
  colour: colour.optional(),
}
type Look = z.infer<z.ZodObject<typeof look>>

const widgetData = z.object({
  // Widgets saved before there were several dashboards have none.
  dashboard: z.string().default('home').describe('The id of its dashboard.'),
  type: z.string(),
  title: z.string(),
  settings,
  position: position.describe('Its place on a desktop, 12 columns wide.'),
  phone: position.optional().describe('Its place on a phone, 4 columns wide.'),
  // Widgets saved before these existed have none.
  height: height.optional(),
  style: style.optional(),
  icon: icon.optional(),
  colour: colour.optional(),
})
type WidgetData = z.infer<typeof widgetData>
type StoredWidget = StoredRecord<WidgetData>

const DASHBOARD_ID = "COALESCE(data ->> 'dashboard', 'home')"

export const widgetType: RecordType<WidgetData> = {
  name: 'widget',
  table: 'widgets',
  schema: widgetData,
  title: ({ type, title, settings }) =>
    title || findWidgetType(type)?.label?.(settings) || findWidgetType(type)?.title || type,
  notSearched: ['$.type', '$.dashboard', '$.height', '$.style', '$.icon', '$.colour'],
  visible: `${DASHBOARD_ID} IN (SELECT id FROM dashboards WHERE deleted_at IS NULL)`,
  belongsTo: { type: 'dashboard', id: DASHBOARD_ID, of: ({ dashboard }) => dashboard },
  async checkRestore(db, back) {
    const groups = Map.groupBy(back, ({ data }) => data.dashboard)
    const [dashboards, widgets] = await Promise.all([
      findRecords(db, dashboardType, [...groups.keys()]),
      loadWidgets(db),
    ])
    for (const { id, deletedAt } of dashboards) {
      if (deletedAt !== null) {
        throw new CommandError('conflict', 'Its dashboard is in the trash. Restore that first.')
      }
      const there = widgets.filter(({ data }) => data.dashboard === id).length
      if (there + groups.get(id)!.length > MAX_WIDGETS) {
        throw new CommandError('conflict', `A dashboard holds up to ${MAX_WIDGETS} widgets.`)
      }
    }
  },
}

const widgetSchema = widgetData.extend(recordFields)

const defaultHeight = (type: string): Height => (findWidgetType(type)?.fills ? 'fixed' : 'fit')

const toWidget = ({ data, ...record }: StoredWidget) =>
  widgetSchema.parse({ ...record, height: defaultHeight(data.type), style: 'card', ...data })

function applyLook(
  type: string,
  data: WidgetData,
  { height, style, icon, colour }: Look,
): WidgetData {
  if (height === 'fit' && findWidgetType(type)?.fills) {
    throw new CommandError(
      'invalid_input',
      `A widget of type ${type} fills its box, so its height must be fixed.`,
    )
  }
  const next = { ...data }
  if (height) next.height = height
  if (style) next.style = style
  if (icon) next.icon = icon
  if (icon === null) delete next.icon
  if (colour) next.colour = colour
  return next
}

const layoutOf = (widgets: StoredWidget[], layout: Layout): Placed[] =>
  layout === 'phone'
    ? phoneLayout(widgets.map(({ id, data }) => ({ id, ...data })))
    : settle(widgets.map(({ id, data }) => ({ id, ...data.position })))

const loadWidgets = (db: D1Database) => listRecords(db, widgetType, 'live', MAX_ALL_WIDGETS)

const loadDashboard = async (db: D1Database, dashboard: string) =>
  (await loadWidgets(db)).filter((widget) => widget.data.dashboard === dashboard)

export const dashboardWithWidgets = dashboardSchema.extend({ widgets: z.array(widgetSchema) })

/** Every dashboard as the page shows it, with its widgets in reading order. */
export async function readDeck(db: D1Database) {
  const [dashboards, all] = await Promise.all([readDashboards(db), loadWidgets(db)])
  return dashboards.map((dashboard) => {
    const widgets = all.filter((widget) => widget.data.dashboard === dashboard.id)
    const phone = new Map(layoutOf(widgets, 'phone').map(({ id, ...box }) => [id, box]))
    return {
      ...dashboard,
      widgets: layoutOf(widgets, 'desktop').map(({ id, ...position }) => ({
        ...toWidget(widgets.find((widget) => widget.id === id)!),
        position,
        phone: phone.get(id),
      })),
    }
  })
}

async function checkDashboard(db: D1Database, id: string) {
  if ((await findRecord(db, dashboardType, id)).deletedAt !== null) {
    throw new CommandError('conflict', 'This dashboard is in the trash. Restore it first.')
  }
}

/** Saves the position of each widget that has moved, skipping new ones. */
function savePositions(
  draft: Draft,
  widgets: StoredWidget[],
  boxes: Placed[],
  layout: Layout,
  heights: ReadonlyMap<string, Height> = new Map(),
) {
  const field = layout === 'phone' ? 'phone' : 'position'
  const versions = new Map(widgets.map(({ id, version }) => [id, version]))
  for (const { id, ...position } of boxes) {
    const widget = widgets.find((candidate) => candidate.id === id)
    if (!widget) continue
    const saved = widget.data[field]
    const height = heights.get(id)
    if (
      !height &&
      saved &&
      (['x', 'y', 'w', 'h'] as const).every((key) => saved[key] === position[key])
    ) {
      continue
    }
    const data = { ...widget.data, [field]: position, ...(height && { height }) }
    versions.set(id, draft.set(widgetType, widget, { data, deletedAt: null }).version)
  }
  return versions
}

function checkSettings(type: string, value: Record<string, unknown>): Record<string, unknown> {
  const definition = findWidgetType(type)
  if (!definition) {
    throw new CommandError('invalid_input', `This deck has no ${type} widget.`)
  }
  const result = definition.settings.safeParse(value)
  if (result.success) return result.data
  const problems = result.error.issues.map((issue) =>
    issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message,
  )
  throw new CommandError(
    'invalid_input',
    `The ${type} settings are not valid. ${problems.join(' ')}`,
  )
}

// Agents cannot see the page, so this tells them what works on it.
const ADVICE = [
  'Give the page a main part and a side part, such as 8 and 4 columns, instead of many boxes of the same size.',
  'Put what needs the owner first. Put small extras last, or at the side.',
  'Keep the height as fit where canFit is true, so nothing is cut off or half empty.',
  'Give the main widgets an icon. Use few colours, each with one meaning: teal, violet and pink for groups, as amber, green and blue already mean a status.',
  'Split a long list into groups, with a widget for each, two across.',
  'Use the widget made for the content: agenda for anything with a date, tracker_items for things you follow, number for a figure. Use custom HTML only for what no other widget can show.',
  'With several tracker_items widgets, put a tracker_filter above them.',
  'Do not repeat a widget’s title in its content.',
  'Three or four small number widgets of the same width look good in a row.',
]

export const widgetTypesList = defineRead({
  name: 'widget_types',
  title: 'List widget types',
  description:
    'List the kinds of widget this deck has, with a JSON schema for the settings of each. It also has advice on layout. Read this before adding or changing widgets.',
  input: z.object({}),
  output: z.object({
    columns: z
      .object({ desktop: z.number().int(), phone: z.number().int() })
      .describe('How many columns each layout has.'),
    advice: z.array(z.string()).describe('How to make a dashboard that looks good.'),
    types: z.array(
      z.object({
        type: z.string(),
        title: z.string(),
        description: z.string(),
        defaultSize: z.object({ w: z.number().int(), h: z.number().int() }),
        canFit: z.boolean().describe('Whether its height can be fit.'),
        settings: settings.describe('JSON schema for the settings.'),
      }),
    ),
  }),
  async run() {
    return {
      columns: COLUMNS,
      advice: ADVICE,
      types: widgetTypes.map(({ type, title, description, size, fills, settings }) => ({
        type,
        title,
        description,
        defaultSize: size,
        canFit: !fills,
        settings: z.toJSONSchema(settings, { io: 'input' }) as Record<string, unknown>,
      })),
    }
  },
})

export const widgetsAdd = defineWrite({
  name: 'widgets_add',
  title: 'Add widgets',
  description:
    'Add one or more widgets to a dashboard as a single change, so one undo removes them all. Read widget_types first for the settings each type takes. Leave out position to use the next free space, and height to fit the content where possible. Other widgets move down to make room. On a phone, new widgets go at the bottom.',
  input: z.object({
    dashboard: z
      .string()
      .min(1)
      .max(100)
      .optional()
      .describe('The id of the dashboard. Leave out for the first one.'),
    widgets: z
      .array(
        z.object({
          type: z.enum(widgetTypes.map(({ type }) => type)),
          title: title.default('').describe('Shown above the widget. Leave empty for none.'),
          settings: settings.describe('As described by widget_types.'),
          position: position.optional(),
          ...look,
        }),
      )
      .min(1)
      .max(20),
  }),
  output: z.object({ widgets: z.array(widgetSchema) }),
  destructive: false,
  // An embed asks another site for its page.
  openWorld: true,
  async prepare({ dashboard: chosen, widgets: added }, { db }, draft) {
    const dashboard = chosen ?? (await readDashboards(db))[0]?.id
    if (dashboard === undefined) {
      throw new CommandError('conflict', 'This deck has no dashboard. Add one first.')
    }
    await checkDashboard(db, dashboard)
    const existing = await loadDashboard(db, dashboard)
    if (existing.length + added.length > MAX_WIDGETS) {
      throw new CommandError('conflict', `A dashboard holds up to ${MAX_WIDGETS} widgets.`)
    }
    const planned = added.map((widget) => ({
      ...widget,
      id: crypto.randomUUID(),
      settings: checkSettings(widget.type, widget.settings),
    }))

    let layout = layoutOf(existing, 'desktop')
    const positioned = planned.flatMap(({ id, position }) =>
      position ? [{ id, ...position }] : [],
    )
    if (positioned.length) {
      layout = settle([...layout, ...positioned], new Set(positioned.map(({ id }) => id)))
      savePositions(draft, existing, layout, 'desktop')
    }
    for (const { id, type, position } of planned) {
      if (position) continue
      const { size } = findWidgetType(type)!
      layout.push({ id, ...findSpace(layout, size, COLUMNS.desktop) })
    }

    const created = planned.map(({ id, type, title, settings, ...chosen }) => {
      const { id: _id, ...position } = layout.find((box) => box.id === id)!
      const data: WidgetData = applyLook(
        type,
        { dashboard, type, title, settings, position },
        {
          ...chosen,
          height: chosen.height ?? defaultHeight(type),
          style: chosen.style ?? findWidgetType(type)!.style,
        },
      )
      return toWidget(draft.create(widgetType, data, id))
    })
    return {
      summary: created.length === 1 ? 'Added a widget' : `Added ${created.length} widgets`,
      result: { widgets: created },
    }
  },
})

const target = {
  id: z.string().min(1).max(100).describe('The id of the widget.'),
  version: z.number().int().min(1).describe('The version you last read.'),
}

export const widgetUpdate = defineWrite({
  name: 'widget_update',
  title: 'Edit a widget',
  description:
    'Change the title, settings or look of one widget. Read it with deck_overview first and pass its version. Send only the settings to change; the rest stay as they are. Pass a dashboard id to move it to another dashboard. Use dashboard_arrange to move or resize it.',
  input: z.object({
    ...target,
    title: title.optional(),
    settings: settings.optional(),
    dashboard: z.string().min(1).max(100).optional(),
    ...look,
  }),
  output: z.object({ widget: widgetSchema }),
  destructive: true,
  // An embed asks another site for its page.
  openWorld: true,
  async prepare({ id, version, title, settings, dashboard, ...changes }, { db }, draft) {
    const before = await findRecord(db, widgetType, id)
    const data: WidgetData = {
      ...applyLook(before.data.type, before.data, changes),
      title: title ?? before.data.title,
      settings: checkSettings(before.data.type, { ...before.data.settings, ...settings }),
    }
    if (dashboard !== undefined && dashboard !== data.dashboard) {
      await checkDashboard(db, dashboard)
      const others = await loadDashboard(db, dashboard)
      if (others.length >= MAX_WIDGETS) {
        throw new CommandError('conflict', `A dashboard holds up to ${MAX_WIDGETS} widgets.`)
      }
      data.dashboard = dashboard
      data.position = findSpace(layoutOf(others, 'desktop'), data.position, COLUMNS.desktop)
      delete data.phone
    }
    return {
      summary: 'Edited a widget',
      result: { widget: toWidget(draft.update(widgetType, before, version, data)) },
    }
  },
})

export const widgetDelete = defineWrite({
  name: 'widget_delete',
  title: 'Delete a widget',
  description:
    'Move one widget to the trash. Read it with deck_overview first and pass its version. It can be restored with undo or trash_restore.',
  input: z.object(target),
  output: z.object({ id: z.string() }),
  destructive: true,
  async prepare({ id, version }, { db }, draft) {
    draft.trash(widgetType, await findRecord(db, widgetType, id), version)
    return { summary: 'Deleted a widget', result: { id } }
  },
})

export const dashboardArrange = defineWrite({
  name: 'dashboard_arrange',
  title: 'Move and resize widgets',
  description:
    'Move or resize widgets on one dashboard as a single change. The desktop layout has 12 columns and the phone layout has 4, and changing one leaves the other alone. Read their positions and versions with deck_overview first, and send only the ones to move. Widgets float upwards to fill gaps, and others move down to make room. On the page, widgets with a fit height take only the space they need, and those below follow.',
  input: z.object({
    layout: z.enum(['desktop', 'phone']).default('desktop'),
    widgets: z
      .array(z.object({ ...target, position, height: height.optional() }))
      .min(1)
      .max(MAX_WIDGETS),
  }),
  output: z.object({
    widgets: z
      .array(z.object({ id: z.string(), version: z.number().int(), position }))
      .describe(
        'The whole new layout, with the versions to pass if you arrange the other one next.',
      ),
  }),
  destructive: true,
  async prepare({ layout, widgets: moves }, { db }, draft) {
    const columns = COLUMNS[layout]
    if (moves.some(({ position: { x, w } }) => x + w > columns)) {
      throw new CommandError(
        'invalid_input',
        `On a ${layout}, x plus w must be ${columns} or less.`,
      )
    }
    const { dashboard } = (await findRecord(db, widgetType, moves[0]!.id)).data
    const widgets = await loadDashboard(db, dashboard)
    const boxes = new Map(layoutOf(widgets, layout).map((box) => [box.id, box]))
    const heights = new Map<string, Height>()
    for (const { id, version, position, height } of moves) {
      const widget =
        widgets.find((candidate) => candidate.id === id) ?? (await findRecord(db, widgetType, id))
      draft.check(widgetType, widget, version)
      if (widget.data.dashboard !== dashboard) {
        throw new CommandError('invalid_input', 'These widgets are on different dashboards.')
      }
      boxes.set(id, { id, ...position })
      if (height && height !== (widget.data.height ?? defaultHeight(widget.data.type))) {
        applyLook(widget.data.type, widget.data, { height })
        heights.set(id, height)
      }
    }
    const arranged = settle([...boxes.values()], new Set(moves.map(({ id }) => id)))
    const versions = savePositions(draft, widgets, arranged, layout, heights)
    if (draft.isEmpty) {
      throw new CommandError('conflict', 'The widgets are already in those positions.')
    }
    return {
      summary: moves.length === 1 ? 'Moved a widget' : 'Rearranged the dashboard',
      result: {
        widgets: arranged.map(({ id, ...position }) => ({
          id,
          version: versions.get(id)!,
          position,
        })),
      },
    }
  },
})
