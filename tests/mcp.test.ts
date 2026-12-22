import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { describe, expect, it } from 'vitest'
import { commands } from '../src/worker/commands/index.js'
import { command, countRecords, ORIGIN, send, signToken } from './helpers.js'

type Era = 'legacy' | 'auto'

async function connect(mode: Era): Promise<Client> {
  const token = await signToken()
  const client = new Client(
    { name: 'test-agent', version: '1.2.3' },
    { versionNegotiation: { mode } },
  )
  await client.connect(
    new StreamableHTTPClientTransport(new URL('/mcp', ORIGIN), {
      requestInit: {
        headers: { 'Cf-Access-Jwt-Assertion': token, 'User-Agent': 'test-agent-http/9' },
      },
      fetch: (input, init) => send(String(input), init as RequestInit),
    }),
  )
  return client
}

describe.each<[Era, string]>([
  // An older client names itself only when connecting, so the User-Agent is recorded instead.
  ['legacy', 'test-agent-http/9'],
  ['auto', 'test-agent 1.2.3'],
])('an MCP client using %s negotiation', (era, recordedClient) => {
  it('finds every command as a tool', async () => {
    const client = await connect(era)
    const { tools } = await client.listTools()
    expect(tools.map((tool) => tool.name).sort()).toEqual(commands.map((c) => c.name).sort())
    for (const tool of tools) {
      const access = commands.find((c) => c.name === tool.name)!.access
      expect(tool.annotations?.readOnlyHint).toBe(access === 'read')
    }
    await client.close()
  })

  it('adds a note that the page then shows, and logs the agent', async () => {
    const client = await connect(era)
    const added = await client.callTool({ name: 'notes_add', arguments: { text: 'From an agent' } })
    expect(added.isError).toBeFalsy()

    const by = { name: 'owner@example.com', via: 'mcp', client: recordedClient }
    expect(await (await command('deck_overview', {})).json()).toMatchObject({
      noteCount: 1,
      notes: [{ text: 'From an agent', createdBy: by }],
    })
    const log = await client.callTool({ name: 'activity_list', arguments: {} })
    expect(log.structuredContent).toMatchObject({ activity: [{ command: 'notes_add', by }] })
    await client.close()
  })

  it('refuses invalid input without saving anything', async () => {
    const client = await connect(era)
    const outcome = await client
      .callTool({ name: 'notes_add', arguments: { text: '  ' } })
      .then((result) => result.isError === true)
      .catch(() => true)
    expect(outcome).toBe(true)
    expect(await countRecords()).toBe(0)
    await client.close()
  })
})

it('accepts MCP requests from its own address but not from another site', async () => {
  const listTools = async (origin: string) =>
    send('/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'Cf-Access-Jwt-Assertion': await signToken(),
        Origin: origin,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })
  expect((await listTools(ORIGIN)).status).toBe(200)
  expect((await listTools('https://evil.example')).status).toBe(403)
})
