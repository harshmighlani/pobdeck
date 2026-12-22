// Adds a note to a locally running deck over MCP: npm run dev, then npm run try:mcp -- "Your note"
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

const client = new Client(
  { name: 'pobdeck-local-check', version: '1.0.0' },
  { versionNegotiation: { mode: 'auto' } },
)
await client.connect(
  new StreamableHTTPClientTransport(new URL(process.env.MCP_URL ?? 'http://localhost:5173/mcp')),
)
const { tools } = await client.listTools()
console.log('Tools:', tools.map((tool) => tool.name).join(', '))
const text = process.argv[2] ?? 'Hello from an MCP client'
await client.callTool({ name: 'notes_add', arguments: { text } })
const overview = await client.callTool({ name: 'deck_overview', arguments: { limit: 1 } })
console.log(JSON.stringify(overview.structuredContent, null, 2))
await client.close()
