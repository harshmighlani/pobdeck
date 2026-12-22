import { ZodError } from 'zod'
import type { Identity } from './access.js'
import { commands, executeCommand } from './commands/index.js'
import { CommandError } from './commands/errors.js'
import type { DeckEnv } from './env.js'
import { errorResponse, json } from './http.js'

const MAX_BODY_BYTES = 64 * 1024
const STATUS = { not_found: 404, conflict: 409, invalid_input: 400 } as const

/** POST /api/commands/:name, with the command's input as the JSON body. */
export async function handleApi(
  request: Request,
  env: DeckEnv,
  identity: Identity,
): Promise<Response> {
  const url = new URL(request.url)
  const name = url.pathname.match(/^\/api\/commands\/([a-z_]+)$/)?.[1]
  const command = commands.find((candidate) => candidate.name === name)
  if (!command) return errorResponse(404, 'not_found', 'No such command.')
  if (request.method !== 'POST') return errorResponse(405, 'method_not_allowed', 'Use POST.')

  // The browser sends the Access cookie by itself, so refuse requests started by other sites.
  const origin = request.headers.get('Origin')
  if (origin !== null && origin !== url.origin) {
    return errorResponse(403, 'wrong_origin', 'Requests from other sites are not allowed.')
  }
  if (request.headers.get('Content-Type')?.split(';')[0]?.trim() !== 'application/json') {
    return errorResponse(415, 'unsupported_media_type', 'Send JSON.')
  }

  const body = await request.arrayBuffer()
  if (body.byteLength > (command.maxBytes ?? MAX_BODY_BYTES)) {
    return errorResponse(413, 'too_large', 'The request is too large.')
  }
  let input: unknown
  try {
    input = JSON.parse(new TextDecoder().decode(body))
  } catch {
    return errorResponse(400, 'invalid_json', 'The request is not valid JSON.')
  }

  try {
    return json(
      await executeCommand(command, input, {
        db: env.DB,
        files: env.FILES ?? null,
        actor: { ...identity, via: 'ui', client: null },
        origin: url.origin,
      }),
    )
  } catch (error) {
    if (error instanceof ZodError) {
      return errorResponse(400, 'invalid_input', error.issues.map((i) => i.message).join(' '))
    }
    if (error instanceof CommandError) {
      return errorResponse(STATUS[error.code], error.code, error.message)
    }
    throw error
  }
}
