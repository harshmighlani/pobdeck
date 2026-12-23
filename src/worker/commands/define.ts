import { z } from 'zod'
import type { Draft } from './store.js'

export interface Actor {
  subject: string
  name: string
  via: 'ui' | 'mcp'
  /** Self-reported by the client, so it is a record and not proof. */
  client: string | null
}

export interface CommandContext {
  db: D1Database
  /** Null if this deck has no file storage. */
  files: R2Bucket | null
  now: string
}

interface CommandBase<I extends z.ZodObject, O extends z.ZodObject> {
  name: string
  title: string
  description: string
  input: I
  output: O
  /** The largest request the page can send, if this takes more than text. */
  maxBytes?: number
  /** True if it can contact other sites. */
  openWorld?: boolean
}

export interface ReadCommand<
  I extends z.ZodObject = z.ZodObject,
  O extends z.ZodObject = z.ZodObject,
> extends CommandBase<I, O> {
  access: 'read'
  run(input: z.output<I>, context: CommandContext): Promise<z.output<O>>
}

export interface PreparedWrite<Result> {
  /** Shown in the activity log. */
  summary: string
  undoes?: string
  /** True if the page saved this while the owner types, so it can join the entry before it. */
  sitting?: boolean | undefined
  result: Result
}

/**
 * A write puts its changes in the draft instead of saving them. `executeCommand` commits the
 * draft, so a command cannot write without being logged and undoable.
 */
export interface WriteCommand<
  I extends z.ZodObject = z.ZodObject,
  O extends z.ZodObject = z.ZodObject,
> extends CommandBase<I, O> {
  access: 'write'
  /** True if it changes or removes something that was already there, even though undo works. */
  destructive: boolean
  prepare(
    input: z.output<I>,
    context: CommandContext,
    draft: Draft,
  ): Promise<PreparedWrite<z.output<O>>>
}

export interface PageContext extends CommandContext {
  actor: Actor
  /** Null if this deployment cannot send email. */
  mail: SendEmail | null
  /** The deck's own address. */
  origin: string
}

/**
 * Runs from the page and is never offered to agents. It saves its own changes, if any, so it is
 * the one way round the history.
 */
export interface PageOnlyCommand<
  I extends z.ZodObject = z.ZodObject,
  O extends z.ZodObject = z.ZodObject,
> extends CommandBase<I, O> {
  access: 'page'
  run(input: z.output<I>, context: PageContext): Promise<z.output<O>>
}

export type Command = ReadCommand | WriteCommand | PageOnlyCommand

export function definePageOnly<I extends z.ZodObject, O extends z.ZodObject>(
  command: Omit<PageOnlyCommand<I, O>, 'access'>,
): Command {
  return { ...command, access: 'page' } as unknown as PageOnlyCommand
}

export function defineRead<I extends z.ZodObject, O extends z.ZodObject>(
  command: Omit<ReadCommand<I, O>, 'access'>,
): Command {
  return { ...command, access: 'read' } as unknown as ReadCommand
}

/**
 * Every write can be tried without saving. A saved one also returns the id of its activity entry,
 * which `undo` accepts.
 */
export function defineWrite<I extends z.ZodObject, O extends z.ZodObject>(
  command: Omit<WriteCommand<I, O>, 'access'>,
): Command {
  const input = command.input.extend({
    dryRun: z
      .boolean()
      .default(false)
      .describe('Check the change and return its result without saving anything.'),
  })
  const output = command.output.extend({
    activityId: z.string().optional().describe('Pass this to undo to reverse the change.'),
    dryRun: z.literal(true).optional().describe('Present if nothing was saved.'),
  })
  return { ...command, input, output, access: 'write' } as unknown as WriteCommand
}
