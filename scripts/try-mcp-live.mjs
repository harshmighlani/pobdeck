// Signs in to a deployed deck through Access, as an agent would, then reads and writes.
// Usage: npm run try:mcp:live -- https://your-deck.example.com
// Tokens stay in memory and are never printed.
import { createServer } from 'node:http'
import {
  Client,
  StreamableHTTPClientTransport,
  UnauthorizedError,
} from '@modelcontextprotocol/client'

const deck = process.argv[2]
if (!deck) {
  console.error('Give the deck address, such as https://your-deck.example.com')
  process.exit(1)
}
const PORT = 8976
const state = crypto.randomUUID()
const saved = {}

const provider = {
  redirectUrl: `http://localhost:${PORT}/callback`,
  clientMetadata: {
    client_name: 'POBdeck live check',
    redirect_uris: [`http://localhost:${PORT}/callback`],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  },
  state: () => state,
  clientInformation: () => saved.client,
  saveClientInformation: (client) => void (saved.client = client),
  tokens: () => saved.tokens,
  saveTokens: (tokens) => void (saved.tokens = tokens),
  redirectToAuthorization: (url) => console.log(`SIGN IN: ${url}`),
  saveCodeVerifier: (verifier) => void (saved.verifier = verifier),
  codeVerifier: () => saved.verifier,
}

const callback = new Promise((resolve, reject) => {
  const server = createServer((request, response) => {
    const url = new URL(request.url, provider.redirectUrl)
    if (url.pathname !== '/callback') return void response.writeHead(404).end()
    const valid = url.searchParams.get('state') === state && url.searchParams.has('code')
    response.end(valid ? 'Signed in. You can close this tab.' : 'Sign-in failed.')
    server.close()
    if (valid) resolve(url.searchParams)
    else reject(new Error(`Sign-in failed: ${url.searchParams.get('error') ?? 'wrong state'}`))
  })
  server.on('error', reject)
  server.listen(PORT, 'localhost')
  setTimeout(() => reject(new Error('Nobody signed in within 9 minutes.')), 540_000).unref()
})

const newTransport = () =>
  new StreamableHTTPClientTransport(new URL('/mcp', deck), { authProvider: provider })
const newClient = () =>
  new Client(
    { name: 'pobdeck-live-check', version: '1.0.0' },
    { versionNegotiation: { mode: 'auto' } },
  )

const first = newTransport()
try {
  await newClient().connect(first)
  throw new Error('The deck let an agent in without signing in.')
} catch (error) {
  if (!(error instanceof UnauthorizedError)) throw error
}
await first.finishAuth(await callback)
console.log(`Signed in. Access token lasts ${saved.tokens.expires_in} seconds.`)
console.log(`Refresh token issued: ${Boolean(saved.tokens.refresh_token)}`)

const client = newClient()
await client.connect(newTransport())
const { tools } = await client.listTools()
console.log('Tools:', tools.map((tool) => tool.name).join(', '))
const added = await client.callTool({
  name: 'notes_add',
  arguments: { text: 'Hello from the live MCP check' },
})
console.log('Write:', added.isError ? 'FAILED' : 'ok')
const log = await client.callTool({ name: 'activity_list', arguments: { limit: 1 } })
const { via, client: agent } = log.structuredContent.activity[0].by
console.log('Logged as:', via, '/', agent)

// Break the access token, so the client has to use its refresh token.
const before = saved.tokens.access_token
saved.tokens = { ...saved.tokens, access_token: 'expired' }
const again = newClient()
await again.connect(newTransport())
await again.callTool({ name: 'deck_overview', arguments: {} })
const renewed = !['expired', before].includes(saved.tokens.access_token)
console.log('Read after renewing the token:', renewed ? 'ok' : 'FAILED')
process.exit(renewed ? 0 : 1)
