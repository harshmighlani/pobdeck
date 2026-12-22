import { version } from '../../package.json'
import { McpServer } from '@modelcontextprotocol/server'
import { createMcpHandler } from 'agents/mcp/server'
import type { Identity } from './access.js'
import { commands, executeCommand } from './commands/index.js'
import { CommandError } from './commands/errors.js'
import type { DeckEnv } from './env.js'

/**
 * Newer clients name themselves on every request. Older ones do so only when they connect,
 * which a stateless server cannot remember, so fall back to the User-Agent header.
 */
function describeClient(server: McpServer, request: Request): string | null {
  const info = server.server.getClientVersion()
  const name = info ? `${info.name} ${info.version}` : request.headers.get('User-Agent')
  return name?.trim().slice(0, 200) || null
}

/** `/mcp` offers every command but page-only ones. `/mcp/read` offers only those that change nothing. */
export function handleMcp(
  request: Request,
  env: DeckEnv,
  ctx: ExecutionContext,
  identity: Identity,
): Promise<Response> {
  const { hostname, pathname } = new URL(request.url)
  const readOnly = pathname === '/mcp/read'
  const offered = commands.filter(
    ({ access }) => access === 'read' || (access === 'write' && !readOnly),
  )

  const handler = createMcpHandler(
    () => {
      const server = new McpServer({ name: 'pobdeck', version })
      for (const command of offered) {
        server.registerTool(
          command.name,
          {
            title: command.title,
            description: command.description,
            inputSchema: command.input,
            outputSchema: command.output,
            annotations: {
              readOnlyHint: command.access === 'read',
              destructiveHint: command.access === 'write' && command.destructive,
              openWorldHint: command.openWorld ?? false,
            },
          },
          async (input: unknown) => {
            try {
              const result = await executeCommand(command, input, {
                db: env.DB,
                files: env.FILES ?? null,
                actor: { ...identity, via: 'mcp', client: describeClient(server, request) },
              })
              return {
                content: [{ type: 'text' as const, text: JSON.stringify(result) }],
                structuredContent: result,
              }
            } catch (error) {
              const refused = error instanceof CommandError
              if (!refused) console.error(`MCP tool ${command.name} failed`, error)
              const text = refused ? error.message : 'The deck could not complete this.'
              return {
                content: [{ type: 'text' as const, text }],
                isError: true,
              }
            }
          },
        )
      }
      return server
    },
    {
      route: pathname,
      corsOptions: false,
      // The Access token check has already passed. These allow the deck's own address only.
      allowedHostnames: [hostname],
      allowedOriginHostnames: [hostname],
      onerror: (error) => console.error('MCP request failed', error),
    },
  )
  return handler(request, env, ctx)
}
