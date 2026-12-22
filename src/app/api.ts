import type { LabelColour } from '../shared/colours.js'
import type { Box } from '../shared/grid.js'
import type { IconName } from '../shared/icons.js'
import type { Height, Style } from '../shared/look.js'
import type { Colours, Corners } from '../shared/theme.js'

export interface Actor {
  name: string
  via: 'ui' | 'mcp'
  client: string | null
}
export type Appearance = 'system' | 'light' | 'dark'
export interface Settings {
  appearance: Appearance
  theme: string
  timeZone: string
  dayStart: number
  version: number
}
export interface Theme {
  id: string
  name: string
  builtIn: boolean
  version?: number
  corners?: Corners
  light?: Colours
  dark?: Colours
}
export interface DashboardInfo {
  id: string
  name: string
  version: number
}
export interface DashboardData extends DashboardInfo {
  widgets: Widget[]
}
export interface Widget<Values = Record<string, unknown>> {
  id: string
  type: string
  title: string
  settings: Values
  dashboard: string
  position: Box
  phone: Box
  height: Height
  style: Style
  icon?: IconName
  colour?: LabelColour
  version: number
}
/** The parts of JSON schema that widget settings use. */
export interface FieldSchema {
  type?: string
  title?: string
  description?: string
  default?: unknown
  enum?: string[]
  /** What to call each choice, in place of its value. */
  labels?: Record<string, string>
  /** A read command and the list in its result to choose from, by `id` and `name`. */
  optionsFrom?: { command: string; list: string }
  /** `markdown`, or a module's own input for this value, by its name in `editors`. */
  editor?: string
  format?: string
  minLength?: number
  maxLength?: number
  minimum?: number
  maximum?: number
  maxItems?: number
  items?: FieldSchema
  properties?: Record<string, FieldSchema>
  required?: string[]
}
export interface WidgetType {
  type: string
  title: string
  description: string
  canFit: boolean
  settings: FieldSchema
}
export interface Activity {
  id: string
  summary: string
  at: string
  by: Actor
  canUndo: boolean
  changes: { type: string; id: string; title: string }[]
}
export interface RecordState {
  data: Record<string, unknown>
  inTrash: boolean
}
export interface ChangeDetail {
  id: string
  title: string
  before: RecordState | null
  after: RecordState
}
export interface TrashItem {
  type: string
  id: string
  title: string
  deletedAt: string
  deletedBy: Actor
}

export class SignedOutError extends Error {
  constructor() {
    super('Your sign-in has run out. Sign in again to carry on.')
  }
}

export async function runCommand<Result>(name: string, input: object = {}): Promise<Result> {
  const response = await fetch(`/api/commands/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    // Access can answer with a redirect to its sign-in page, which a script cannot follow.
    redirect: 'manual',
  }).catch(() => {
    throw new Error('The deck could not be reached. Check your connection.')
  })
  if (response.status === 401 || response.type === 'opaqueredirect') throw new SignedOutError()
  const body = await response.json().catch(() => null)
  if (!response.ok || body === null) {
    throw new Error(body?.error?.message ?? 'The deck did not respond. Try again.')
  }
  return body as Result
}
