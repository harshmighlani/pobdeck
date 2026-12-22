import type { z } from 'zod'

export interface Actor {
  subject: string
  name: string
  via: 'ui' | 'mcp'
  /** Self-reported by the client, so it is a record and not proof. */
  client: string | null
}

export interface CommandContext {
  db: D1Database
  actor: Actor
}

interface CommandBase<I extends z.ZodObject, O extends z.ZodObject> {
  name: string
  title: string
  description: string
  input: I
  output: O
}

export interface ReadCommand<
  I extends z.ZodObject = z.ZodObject,
  O extends z.ZodObject = z.ZodObject,
> extends CommandBase<I, O> {
  access: 'read'
  run(input: z.output<I>, context: CommandContext): Promise<z.output<O>>
}

export interface WriteStamp {
  id: string
  now: string
}

export interface PreparedWrite<Result> {
  statements: D1PreparedStatement[]
  activity: { targetId: string; summary: string }
  result: Result
}

/**
 * A write returns its statements instead of running them. `executeCommand` adds the activity
 * entry and runs everything in one batch, so a command cannot write without being logged.
 */
export interface WriteCommand<
  I extends z.ZodObject = z.ZodObject,
  O extends z.ZodObject = z.ZodObject,
> extends CommandBase<I, O> {
  access: 'write'
  prepare(
    input: z.output<I>,
    context: CommandContext,
    stamp: WriteStamp,
  ): PreparedWrite<z.output<O>> | Promise<PreparedWrite<z.output<O>>>
}

export type Command = ReadCommand | WriteCommand

export function defineRead<I extends z.ZodObject, O extends z.ZodObject>(
  command: Omit<ReadCommand<I, O>, 'access'>,
): Command {
  return { ...command, access: 'read' } as unknown as ReadCommand
}

export function defineWrite<I extends z.ZodObject, O extends z.ZodObject>(
  command: Omit<WriteCommand<I, O>, 'access'>,
): Command {
  return { ...command, access: 'write' } as unknown as WriteCommand
}
