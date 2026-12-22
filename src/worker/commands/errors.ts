/** A refusal the caller can act on. Its message is shown to people and agents. */
export class CommandError extends Error {
  constructor(
    readonly code: 'not_found' | 'conflict',
    message: string,
  ) {
    super(message)
    this.name = 'CommandError'
  }
}
