import type { DeckEnv } from './env.js'
import { errorResponse } from './http.js'

/** GET /files/:table/:id serves an uploaded file. The caller has already checked the sign-in. */
export async function handleFile(request: Request, env: DeckEnv): Promise<Response> {
  if (request.method !== 'GET') return errorResponse(405, 'method_not_allowed', 'Use GET.')
  const key = new URL(request.url).pathname.match(/^\/files\/([a-z_]+\/[\w-]{1,100})$/)?.[1]
  const file = key ? await env.FILES?.get(key, { onlyIf: request.headers }) : null
  if (!file) return errorResponse(404, 'not_found', 'No such file.')

  const headers = new Headers({
    // Checked against the content when it was saved.
    'Content-Type': file.httpMetadata?.contentType ?? 'application/octet-stream',
    // The browser asks each time, so a file cannot be seen after signing out.
    'Cache-Control': 'private, no-cache',
    ETag: file.httpEtag,
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox",
    'Cross-Origin-Resource-Policy': 'same-origin',
  })
  return 'body' in file
    ? new Response((file as R2ObjectBody).body, { headers })
    : new Response(null, { status: 304, headers })
}
