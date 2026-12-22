import { shareAddress } from '../shared/share.js'
import { errorResponse } from './http.js'

const MAX_BYTES = 256 * 1024

/**
 * Android posts what another app shares here. Nothing is saved: the page opens with the words in a
 * box, because any site could send a form to this address.
 */
export async function handleShare(request: Request): Promise<Response> {
  const go = (address: string) =>
    new Response(null, { status: 303, headers: { Location: address, 'Cache-Control': 'no-store' } })
  // Signing in again can lead back here without what was shared.
  if (request.method !== 'POST') return go('/#/notes')
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BYTES) {
    return errorResponse(413, 'too_large', 'This is too much to share at once.')
  }
  const form = await request.formData().catch(() => null)
  if (!form) return errorResponse(400, 'invalid_input', 'Nothing readable was shared.')
  return go(shareAddress(form))
}
