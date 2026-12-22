import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { describe, expect, it } from 'vitest'
import { commands } from '../src/worker/commands/index.js'
import { command, countSaved, ORIGIN, send, signToken } from './helpers.js'

type Era = 'legacy' | 'auto'

async function connect(mode: Era, path = '/mcp'): Promise<Client> {
  const token = await signToken()
  const client = new Client(
    { name: 'test-agent', version: '1.2.3' },
    { versionNegotiation: { mode } },
  )
  await client.connect(
    new StreamableHTTPClientTransport(new URL(path, ORIGIN), {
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
    const offered = commands.filter(({ access }) => access !== 'page')
    expect(tools.map((tool) => tool.name).sort()).toEqual(offered.map((c) => c.name).sort())
    expect(tools.map((tool) => tool.name)).not.toContain('trash_erase')
    expect(tools.map((tool) => tool.name)).not.toContain('calendar_feed_edit')
    expect(tools.map((tool) => tool.name)).not.toContain('export_read')
    expect(tools.map((tool) => tool.name)).not.toContain('connection_check')
    // Agents choose better from a short list.
    expect(tools.length).toBeLessThan(40)
    for (const tool of tools) {
      const { access } = commands.find((c) => c.name === tool.name)!
      expect(tool.annotations?.readOnlyHint).toBe(access === 'read')
      expect(tool.annotations?.destructiveHint).toBe(
        [
          'notes_update',
          'notes_organise',
          'undo',
          'settings_update',
          'widget_update',
          'widget_delete',
          'dashboard_arrange',
          'dashboard_edit',
          'events_edit',
          'theme_edit',
          'image_edit',
          'tasks_update',
          'tasks_delete',
          'task_column_edit',
          'task_category_edit',
          'tracker_save',
          'tracker_delete',
          'habits_update',
          'habits_delete',
          'habits_check_in',
        ].includes(tool.name),
      )
    }
    await client.close()
  })

  it('adds a note that the page then shows, and logs the agent', async () => {
    const client = await connect(era)
    const added = await client.callTool({ name: 'notes_add', arguments: { text: 'From an agent' } })
    expect(added.isError).toBeFalsy()

    const by = { name: 'owner@example.com', via: 'mcp', client: recordedClient }
    expect(await (await command('notes_list', {})).json()).toMatchObject({
      noteCount: 1,
      notes: [{ text: 'From an agent', createdBy: by }],
    })
    const log = await client.callTool({ name: 'activity_list', arguments: {} })
    expect(log.structuredContent).toMatchObject({ activity: [{ command: 'notes_add', by }] })
    await client.close()
  })

  it('edits, deletes, restores and undoes, and explains a refusal', async () => {
    const client = await connect(era)
    const call = async (name: string, args: object) => {
      const result = await client.callTool({ name, arguments: args as Record<string, unknown> })
      return { ...result, data: result.structuredContent as Record<string, any> }
    }
    const { note } = (await call('notes_add', { text: 'First' })).data
    const edited = await call('notes_update', { id: note.id, version: 1, text: 'Second' })
    const stale = await call('notes_update', { id: note.id, version: 1, text: 'Lost' })
    expect(stale.isError).toBe(true)
    expect(JSON.stringify(stale.content)).toContain('version 2')

    await call('undo', { activityId: edited.data.activityId })
    await call('notes_organise', { action: 'delete', notes: [note.id] })
    const [item] = (await call('trash_list', {})).data.items
    await call('trash_restore', { type: item.type, id: item.id })
    expect((await call('notes_list', {})).data).toMatchObject({
      noteCount: 1,
      notes: [{ text: 'First', version: 5 }],
    })
    await client.close()
  })

  it('builds, arranges and undoes a dashboard', async () => {
    const client = await connect(era)
    const call = async (name: string, args: object) => {
      const result = await client.callTool({ name, arguments: args as Record<string, unknown> })
      expect(result.isError, JSON.stringify(result.content)).toBeFalsy()
      return result.structuredContent as Record<string, any>
    }
    const { types } = await call('widget_types', {})
    expect(types.map((type: { type: string }) => type.type)).toContain('number')
    const { widgets } = await call('widgets_add', {
      widgets: [
        { type: 'number', title: 'Steps', settings: { value: 9000 } },
        { type: 'link', settings: { label: 'Example', url: 'https://example.com' } },
      ],
    })
    const { activityId } = await call('dashboard_arrange', {
      widgets: [{ id: widgets[1].id, version: 1, position: { x: 0, y: 0, w: 12, h: 2 } }],
    })
    const order = async () =>
      (await call('deck_overview', {})).dashboards[0].widgets.map(
        (widget: { type: string }) => widget.type,
      )
    expect(await order()).toEqual(['link', 'number'])
    await call('undo', { activityId })
    expect(await order()).toEqual(['number', 'link'])

    const bad = await client.callTool({
      name: 'widgets_add',
      arguments: { widgets: [{ type: 'number', settings: { value: 'many' } }] },
    })
    expect(bad.isError).toBe(true)
    expect(JSON.stringify(bad.content)).toContain('value')
    await client.close()
  })

  it('adds a dashboard and makes a theme', async () => {
    const client = await connect(era)
    const call = async (name: string, args: object) => {
      const result = await client.callTool({ name, arguments: args as Record<string, unknown> })
      expect(result.isError, JSON.stringify(result.content)).toBeFalsy()
      return result.structuredContent as Record<string, any>
    }
    const { dashboard } = await call('dashboard_edit', { action: 'add', name: 'Work' })
    await call('widgets_add', {
      dashboard: dashboard.id,
      widgets: [{ type: 'text', settings: { text: 'x' } }],
    })
    const [dark, light, mid] = ['#101010', '#fafafa', '#404040']
    const mode = { background: light, surface: light, panel: light, primaryText: light }
    const colours = { ...mode, text: dark, secondaryText: dark, primary: dark, border: mid }
    const { theme } = await call('theme_edit', {
      action: 'add',
      name: 'Ink',
      light: colours,
      dark: colours,
    })
    await call('settings_update', { version: 1, theme: theme.id })
    const deck = await call('deck_overview', {})
    expect(deck.dashboards.map((item: any) => item.widgets.length)).toEqual([0, 1])
    expect(deck.theme.name).toBe('Ink')
    await client.close()
  })

  it('only reads through the read-only address', async () => {
    const client = await connect(era, '/mcp/read')
    const { tools } = await client.listTools()
    const reads = commands.filter(({ access }) => access === 'read').map(({ name }) => name)
    expect(tools.map(({ name }) => name).sort()).toEqual(reads.sort())
    expect(tools.every((tool) => tool.annotations?.readOnlyHint)).toBe(true)
    const wrote = await client
      .callTool({ name: 'notes_add', arguments: { text: 'x' } })
      .then((result) => result.isError !== true)
      .catch(() => false)
    expect(wrote).toBe(false)
    expect(await countSaved()).toBe(0)
    await client.close()
  })

  it('tries a change without saving it', async () => {
    const client = await connect(era)
    const result = await client.callTool({
      name: 'notes_add',
      arguments: { text: 'Maybe', dryRun: true },
    })
    expect(result.isError, JSON.stringify(result.content)).toBeFalsy()
    expect(result.structuredContent).toMatchObject({ dryRun: true, note: { text: 'Maybe' } })
    expect(await countSaved()).toBe(0)
    await client.close()
  })

  it('refuses invalid input without saving anything', async () => {
    const client = await connect(era)
    const outcome = await client
      .callTool({ name: 'notes_add', arguments: { text: '  ' } })
      .then((result) => result.isError === true)
      .catch(() => true)
    expect(outcome).toBe(true)
    expect(await countSaved()).toBe(0)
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
