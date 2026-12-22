import type { Authenticate } from './access.js'
import { handleApi } from './api.js'
import type { DeckEnv } from './env.js'
import { handleFile } from './files.js'
import { handleFrame } from './frames.js'
import { errorResponse, secure } from './http.js'
import { handleMcp } from './mcp.js'

export interface AppOptions {
  authenticate: Authenticate
  /** Null only in local development, where Vite needs inline scripts. */
  contentSecurityPolicy: string | null
}

const DATA_ROUTES = ['/mcp', '/api', '/frames', '/files']
const isDataRoute = (path: string) =>
  DATA_ROUTES.some((route) => path === route || path.startsWith(`${route}/`))

export function createApp({ authenticate, contentSecurityPolicy }: AppOptions) {
  async function route(request: Request, env: DeckEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    const auth = await authenticate(request, env)

    if (auth.status === 'unconfigured') {
      if (isDataRoute(url.pathname)) {
        return errorResponse(503, 'setup_required', 'Set up Cloudflare Access to use this deck.')
      }
      // Built scripts and styles are public code and hold no owner data.
      if (url.pathname.startsWith('/assets/')) return env.ASSETS.fetch(request)
      return serveSetupGuide(url, env)
    }
    if (auth.status === 'unavailable') {
      return errorResponse(503, 'sign_in_unavailable', 'Sign-in could not be checked. Try again.')
    }
    if (auth.status === 'denied') {
      return errorResponse(401, 'unauthorized', 'Sign in through Cloudflare Access.')
    }

    if (url.pathname === '/mcp' || url.pathname === '/mcp/read') {
      return handleMcp(request, env, ctx, auth.identity)
    }
    if (url.pathname.startsWith('/frames/')) return handleFrame(request, env)
    if (url.pathname.startsWith('/files/')) return handleFile(request, env)
    if (isDataRoute(url.pathname)) return handleApi(request, env, auth.identity)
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

async function serveSetupGuide(url: URL, env: DeckEnv): Promise<Response> {
  const page = await env.ASSETS.fetch(new Request(new URL('/setup', url)))
  const response = new Response(page.body, page)
  response.headers.set('Cache-Control', 'no-store')
  return response
}
