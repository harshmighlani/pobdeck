import { describeSetup, type Authenticate } from './access.js'
import { handleApi } from './api.js'
import { readSettings } from './commands/settings.js'
import type { DeckEnv } from './env.js'
import { handleFile } from './files.js'
import { handleFrame } from './frames.js'
import { errorResponse, json, secure } from './http.js'
import { handleMcp } from './mcp.js'
import { handleShare } from './share.js'

export interface AppOptions {
  authenticate: Authenticate
  /** Null only in local development, where Vite needs inline scripts. */
  contentSecurityPolicy: string | null
}

const DATA_ROUTES = ['/mcp', '/api', '/frames', '/files', '/share']
const isDataRoute = (path: string) =>
  DATA_ROUTES.some((route) => path === route || path.startsWith(`${route}/`))

export function createApp({ authenticate, contentSecurityPolicy }: AppOptions) {
  async function route(request: Request, env: DeckEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    const auth = await authenticate(request, env)

    // Says what is wrong with the setup, and holds nothing else, so it needs no sign-in.
    if (url.pathname === '/setup/status') return json(describeSetup(request, env, auth))
    // Built scripts and styles are public code and hold no owner data. The setup guide needs them.
    if (url.pathname.startsWith('/assets/')) return serveAsset(request, env)

    if (auth.status === 'unconfigured') {
      if (isDataRoute(url.pathname)) {
        return errorResponse(503, 'setup_required', 'Set up Cloudflare Access to use this deck.')
      }
      return serveSetupGuide(url, env, 200)
    }
    if (auth.status === 'unavailable') {
      if (isPage(request, url)) return serveSetupGuide(url, env, 503)
      return errorResponse(503, 'sign_in_unavailable', 'Sign-in could not be checked. Try again.')
    }
    if (auth.status === 'denied') {
      if (isPage(request, url)) return serveSetupGuide(url, env, 401)
      return errorResponse(401, 'unauthorized', 'Sign in through Cloudflare Access.')
    }

    if (url.pathname === '/mcp' || url.pathname === '/mcp/read') {
      return handleMcp(request, env, ctx, auth.identity)
    }
    if (url.pathname.startsWith('/frames/')) return handleFrame(request, env)
    if (url.pathname.startsWith('/files/')) return handleFile(request, env)
    if (url.pathname === '/share') return handleShare(request)
    if (isDataRoute(url.pathname)) return handleApi(request, env, auth.identity)
    if (url.pathname === '/manifest.webmanifest') return serveManifest(request, env)
    return env.ASSETS.fetch(request)
  }

  return {
    async fetch(request: Request, env: DeckEnv, ctx: ExecutionContext): Promise<Response> {
      let response: Response
      try {
        response = await route(request, env, ctx)
      } catch (error) {
        console.error('Request failed', error)
        response = errorResponse(500, 'internal_error', 'Something went wrong.')
      }
      return secure(response, contentSecurityPolicy)
    },
  }
}

/** A built file's name changes with its content, so the browser need not ask for it again. */
async function serveAsset(request: Request, env: DeckEnv): Promise<Response> {
  const asset = await env.ASSETS.fetch(request)
  if (!asset.ok || asset.headers.get('Content-Type')?.startsWith('text/html')) return asset
  const response = new Response(asset.body, asset)
  response.headers.set('Cache-Control', 'public, max-age=31536000, immutable')
  return response
}

/** Installing the deck as an app gives it the owner's name for it. */
async function serveManifest(request: Request, env: DeckEnv): Promise<Response> {
  // Without the browser's headers, so that the answer is never “not changed”. The name may have.
  const file = new Request(request.url)
  const [asset, { name }] = await Promise.all([env.ASSETS.fetch(file), readSettings(env.DB)])
  if (!asset.ok) return asset
  const manifest = await asset.json<Record<string, unknown>>()
  return Response.json(
    { ...manifest, name, short_name: name },
    { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-store' } },
  )
}

/** Whether a browser is opening a page, so that the answer should be one too. */
const isPage = (request: Request, url: URL) =>
  request.method === 'GET' &&
  !isDataRoute(url.pathname) &&
  (request.headers.get('Accept')?.includes('text/html') ?? false)

async function serveSetupGuide(url: URL, env: DeckEnv, status: number): Promise<Response> {
  const page = await env.ASSETS.fetch(new Request(new URL('/setup', url)))
  const response = new Response(page.body, { status, headers: page.headers })
  response.headers.set('Cache-Control', 'no-store')
  return response
}
