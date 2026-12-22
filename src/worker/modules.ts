import type { z } from 'zod'
import type { Command, CommandContext } from './commands/define.js'
import type { Style } from '../shared/look.js'
import type { RecordType } from './commands/store.js'

export interface WidgetType {
  /** Unique across modules. The module's `ui.tsx` has a component with the same name. */
  type: string
  title: string
  /** Tells agents what it shows and when to use it. */
  description: string
  /** Default size in grid cells. */
  size: { w: number; h: number }
  /** True if it fills whatever height it is given, such as a chart, so it cannot fit its content. */
  fills?: true
  /** How it looks unless something else is chosen. */
  style?: Style
  /**
   * Generates the edit form and checks what agents send. Give every field a title, and a default
   * unless it is required.
   */
  settings: z.ZodObject
  /** A short label for the activity log, for widgets without a title. */
  label?(settings: Record<string, unknown>): string
}

/** What a folder in `src/modules` provides. See docs/modules.md. */
export interface DeckModule {
  name: string
  title: string
  recordTypes?: RecordType[]
  commands?: Command[]
  widgets?: WidgetType[]
  /** Runs every ten minutes, with nobody signed in. Keep it short: the free plan allows 10 ms. */
  scheduled?(context: CommandContext): Promise<void>
  /**
   * Something that differs once the module has changed what the page shows without an entry in the
   * activity log. The page asks every few seconds, so read as little as possible.
   */
  changeMarker?(db: D1Database): Promise<string>
  /** A small summary for `deck_overview`. */
  overview?(context: CommandContext): Promise<Record<string, unknown>>
}

/** Keeps the module's own types while checking them against the contract. */
export function defineModule(module: DeckModule): DeckModule {
  return module
}

/** Hides a record type's data type, so that different ones fit in one list. */
export const anyRecord = <Data extends object>(type: RecordType<Data>) =>
  type as unknown as RecordType
