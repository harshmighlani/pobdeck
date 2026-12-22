import { createAccessAuthenticator, readAccessConfig } from './access.js'
import { runScheduled } from './scheduled.js'
import { createApp } from './app.js'
import type { DeckEnv } from './env.js'

const app = createApp({
  authenticate: createAccessAuthenticator(),
  contentSecurityPolicy:
    // Embed widgets can show any https page. Those pages run in a sandbox of their own.
    "default-src 'self'; frame-src 'self' https:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
})

export default {
  fetch: (request, env, ctx) => app.fetch(request, env, ctx),
  // Until Access is set up, the deck does nothing at all.
  scheduled: async (_controller, env) => {
    if (readAccessConfig(env)) await runScheduled(env)
  },
} satisfies ExportedHandler<DeckEnv>
