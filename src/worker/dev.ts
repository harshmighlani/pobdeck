/**
 * Local development entry. Only the Vite dev server loads this file, through
 * wrangler.dev.jsonc. `npm run check:bundle` fails if it ever reaches a build.
 */
import { runScheduled } from './scheduled.js'
import { createApp } from './app.js'
import type { DeckEnv } from './env.js'

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

const app = createApp({
  authenticate: async (request) =>
    LOCAL_HOSTS.has(new URL(request.url).hostname)
      ? { status: 'ok', identity: { subject: 'pobdeck-local-dev', name: 'Local developer' } }
      : { status: 'denied', reason: 'missing' },
  contentSecurityPolicy: null,
})

export default {
  fetch: (request, env, ctx) => app.fetch(request, env, ctx),
  scheduled: (_controller, env) => runScheduled(env),
} satisfies ExportedHandler<DeckEnv>
