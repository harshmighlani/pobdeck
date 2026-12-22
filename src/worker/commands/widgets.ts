import { z } from 'zod'
import { COLUMNS, findSpace, MAX_HEIGHT, MIN_SIZE, settle, type Placed } from '../../shared/grid.js'
import { findWidgetType, widgetTypes } from '../registry.js'
import { defineRead, defineWrite } from './define.js'
import { CommandError } from './errors.js'
import {
  findRecord,
  listRecords,
  recordFields,
  type Draft,
  type RecordType,
  type StoredRecord,
} from './store.js'

const MAX_WIDGETS = 100

const position = z
  .object({
    x: z
      .number()
      .int()
      .min(0)
      .max(COLUMNS - MIN_SIZE)
      .describe('Column of the left edge.'),
    y: z.number().int().min(0).max(1000).describe('Row of the top edge.'),
    w: z.number().int().min(MIN_SIZE).max(COLUMNS).describe('Width in columns.'),
    h: z.number().int().min(MIN_SIZE).max(MAX_HEIGHT).describe('Height in rows, about 5rem each.'),
  })
  .refine(({ x, w }) => x + w <= COLUMNS, `x plus w must be ${COLUMNS} or less.`)

const settings = z.record(z.string(), z.unknown())
const title = z.string().trim().max(100)

const widgetData = z.object({ type: z.string(), title: z.string(), settings, position })
type WidgetData = z.infer<typeof widgetData>
type StoredWidget = StoredRecord<WidgetData>

export const widgetType: RecordType<WidgetData> = {
  name: 'widget',
  table: 'widgets',
  schema: widgetData,
  title: ({ type, title, settings }) =>
    title || findWidgetType(type)?.label?.(settings) || findWidgetType(type)?.title || type,
}

export const widgetSchema = widgetData.extend(recordFields)

const toWidget = ({ data, ...record }: StoredWidget) => widgetSchema.parse({ ...record, ...data })

const place = ({ id, data }: StoredWidget): Placed => ({ id, ...data.position })

const loadWidgets = (db: D1Database) => listRecords(db, widgetType, 'live', MAX_WIDGETS)

/** The widgets as the page shows them, in reading order. */
export async function readDashboard(db: D1Database) {
  const widgets = new Map((await loadWidgets(db)).map((widget) => [widget.id, widget]))
  return settle([...widgets.values()].map(place)).map(({ id, ...position }) => ({
    ...toWidget(widgets.get(id)!),
    position,
  }))
}

/** Saves the position of each widget that has moved, skipping new ones. */
function savePositions(draft: Draft, widgets: StoredWidget[], layout: Placed[]) {
  for (const { id, ...position } of layout) {
    const widget = widgets.find((candidate) => candidate.id === id)
    if (!widget) continue
    const { x, y, w, h } = widget.data.position
    if (x === position.x && y === position.y && w === position.w && h === position.h) continue
    const data = { ...widget.data, position }
    draft.set(widgetType, widget, { data, deletedAt: null })
  }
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

export const widgetTypesList = defineRead({
  name: 'widget_types',
  title: 'List widget types',
  description:
    'List the kinds of widget this deck has, with a JSON schema for the settings of each. Read this before adding or changing widgets.',
  input: z.object({}),
  output: z.object({
    columns: z.number().int().describe('How many columns the dashboard has.'),
    types: z.array(
      z.object({
        type: z.string(),
        title: z.string(),
        description: z.string(),
        defaultSize: z.object({ w: z.number().int(), h: z.number().int() }),
        settings: settings.describe('JSON schema for the settings.'),
      }),
    ),
  }),
  async run() {
    return {
      columns: COLUMNS,
      types: widgetTypes.map(({ type, title, description, size, settings }) => ({
        type,
        title,
        description,
        defaultSize: size,
        settings: z.toJSONSchema(settings, { io: 'input' }) as Record<string, unknown>,
      })),
    }
  },
})

export const widgetsAdd = defineWrite({
  name: 'widgets_add',
  title: 'Add widgets',
  description:
    'Add one or more widgets to the dashboard as a single change, so one undo removes them all. Read widget_types first for the settings each type takes. Leave out position to use the next free space. Other widgets move down to make room.',
  input: z.object({
    widgets: z
      .array(
        z.object({
          type: z.enum(widgetTypes.map(({ type }) => type)),
          title: title.default('').describe('Shown above the widget. Leave empty for none.'),
          settings: settings.describe('As described by widget_types.'),
          position: position.optional(),
        }),
      )
      .min(1)
      .max(20),
  }),
  output: z.object({ widgets: z.array(widgetSchema) }),
  destructive: false,
  async prepare({ widgets: added }, { db }, draft) {
    const existing = await loadWidgets(db)
    if (existing.length + added.length > MAX_WIDGETS) {
      throw new CommandError('conflict', `A dashboard holds up to ${MAX_WIDGETS} widgets.`)
    }
    const planned = added.map((widget) => ({
      ...widget,
      id: crypto.randomUUID(),
      settings: checkSettings(widget.type, widget.settings),
    }))

    let layout = settle(existing.map(place))
    const positioned = planned.flatMap(({ id, position }) =>
      position ? [{ id, ...position }] : [],
    )
    if (positioned.length) {
      layout = settle([...layout, ...positioned], new Set(positioned.map(({ id }) => id)))
      savePositions(draft, existing, layout)
    }
    for (const { id, type, position } of planned) {
      if (!position) layout.push({ id, ...findSpace(layout, findWidgetType(type)!.size) })
    }

    const created = planned.map(({ id, type, title, settings }) => {
      const { id: _id, ...position } = layout.find((box) => box.id === id)!
      return toWidget(draft.create(widgetType, { type, title, settings, position }, id))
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
    'Change the title or settings of one widget. Read it with deck_overview first and pass its version. Send only the settings to change; the rest stay as they are. Use dashboard_arrange to move or resize it.',
  input: z.object({ ...target, title: title.optional(), settings: settings.optional() }),
  output: z.object({ widget: widgetSchema }),
  destructive: true,
  async prepare({ id, version, title, settings }, { db }, draft) {
    const before = await findRecord(db, widgetType, id)
    const data = {
      ...before.data,
      title: title ?? before.data.title,
      settings: checkSettings(before.data.type, { ...before.data.settings, ...settings }),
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
    'Move or resize widgets on the 12-column grid as a single change. Read their positions and versions with deck_overview first, and send only the ones to move. Widgets float upwards to fill gaps, and others move down to make room.',
  input: z.object({
    widgets: z
      .array(z.object({ ...target, position }))
      .min(1)
      .max(MAX_WIDGETS),
  }),
  output: z.object({
    widgets: z.array(z.object({ id: z.string(), position })).describe('The whole new layout.'),
  }),
  destructive: true,
  async prepare({ widgets: moves }, { db }, draft) {
    const widgets = await loadWidgets(db)
    const boxes = new Map(settle(widgets.map(place)).map((box) => [box.id, box]))
    for (const { id, version, position } of moves) {
      const widget =
        widgets.find((candidate) => candidate.id === id) ?? (await findRecord(db, widgetType, id))
      draft.check(widgetType, widget, version)
      boxes.set(id, { id, ...position })
    }
    const layout = settle([...boxes.values()], new Set(moves.map(({ id }) => id)))
    savePositions(draft, widgets, layout)
    if (draft.isEmpty) {
      throw new CommandError('conflict', 'The widgets are already in those positions.')
    }
    return {
      summary: moves.length === 1 ? 'Moved a widget' : 'Rearranged the dashboard',
      result: { widgets: layout.map(({ id, ...position }) => ({ id, position })) },
    }
  },
})
