import { findRecord } from './commands/store.js'
import { CommandError } from './commands/errors.js'
import { widgetType } from './commands/widgets.js'
import type { DeckEnv } from './env.js'
import { errorResponse } from './http.js'

/**
 * Agent-written HTML is shown in two nested frames. Both are sandboxed without the deck's origin,
 * so the HTML cannot reach the deck's data or cookies. The inner frame inherits this policy, which
 * blocks the network. The outer frame's `frame-src` stops the HTML from navigating itself to
 * another site, which would otherwise be a way to send data out.
 */
const FRAME_POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data:',
  'font-src data:',
  'media-src data:',
  "connect-src 'none'",
  "frame-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
  "webrtc 'block'",
  'sandbox allow-scripts',
].join('; ')

/** Theme colours the page passes on, and the CSS variables the HTML can use for them. */
const COLOURS = ['text', 'secondary-text', 'surface', 'panel', 'primary', 'primary-text', 'border']

function themeStyle(params: URLSearchParams): string {
  const variables = COLOURS.flatMap((name) => {
    const value = params.get(name) ?? ''
    return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ? [`--deck-${name}:${value}`] : []
  })
  const scheme = params.get('dark') === '1' ? 'dark' : 'light'
  return `<style>:root{color-scheme:${scheme};scrollbar-width:thin;scrollbar-color:var(--deck-border) transparent;${variables.join(';')}}
body{margin:0;background:var(--deck-surface);color:var(--deck-text);font:0.875rem/1.25rem system-ui,sans-serif}</style>`
}

/**
 * Not every browser knows the `webrtc` rule above, so take WebRTC away as well. HTML that is
 * determined to can get it back, but it still has no deck data to send.
 */
const NO_WEBRTC =
  '<script>delete window.RTCPeerConnection;delete window.webkitRTCPeerConnection;document.currentScript.remove()</script>'

const escapeAttribute = (text: string) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;')

/** GET /frames/:id shows one custom HTML widget. The caller has already checked the sign-in. */
export async function handleFrame(request: Request, env: DeckEnv): Promise<Response> {
  const url = new URL(request.url)
  const id = url.pathname.match(/^\/frames\/([\w-]{1,100})$/)?.[1]
  if (request.method !== 'GET') return errorResponse(405, 'method_not_allowed', 'Use GET.')
  const widget = id ? await findWidget(env.DB, id) : null
  if (!widget) return errorResponse(404, 'not_found', 'No such widget.')

  const html = `<!doctype html><meta charset="utf-8">${NO_WEBRTC}${themeStyle(url.searchParams)}${widget}`
  const page = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Custom HTML</title>
<style>html,body{margin:0;height:100%}iframe{display:block;width:100%;height:100%;border:0}</style>
<iframe title="Custom HTML" sandbox="allow-scripts" srcdoc="${escapeAttribute(html)}"></iframe></html>`
  return new Response(page, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': FRAME_POLICY,
      'X-Frame-Options': 'SAMEORIGIN',
      'X-DNS-Prefetch-Control': 'off',
    },
  })
}

async function findWidget(db: D1Database, id: string): Promise<string | null> {
  try {
    const { data, deletedAt } = await findRecord(db, widgetType, id)
    const { html } = data.settings
    return data.type === 'html' && deletedAt === null && typeof html === 'string' ? html : null
  } catch (error) {
    if (error instanceof CommandError) return null
    throw error
  }
}
