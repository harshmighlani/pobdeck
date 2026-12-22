import { createAccessAuthenticator } from './access.js'
import { createApp } from './app.js'
import type { DeckEnv } from './env.js'

const app = createApp({
  authenticate: createAccessAuthenticator(),
  contentSecurityPolicy:
    "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
})

export default {
  fetch: (request, env, ctx) => app.fetch(request, env, ctx),
} satisfies ExportedHandler<DeckEnv>
