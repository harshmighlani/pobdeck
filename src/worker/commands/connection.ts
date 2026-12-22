import { z } from 'zod'
import { AGENT_ANSWERS, type AgentAnswer } from '../../shared/setup.js'
import { definePageOnly } from './define.js'

const TIMEOUT_MS = 8000

/** Names that bot rules look for. Agents that act for a person use ones like these. */
const AGENTS = [
  { name: 'An ordinary MCP client', userAgent: 'node' },
  { name: 'Claude', userAgent: 'Claude-User/1.0' },
  { name: 'ChatGPT', userAgent: 'ChatGPT-User/1.0' },
  { name: 'A Python agent', userAgent: 'python-httpx/0.28.1' },
]

/** What an answer to a request without a sign-in says about the setup. */
export function readAnswer({ status, headers }: Response): AgentAnswer {
  if (headers.get('cf-mitigated') === 'challenge') return 'blocked'
  const signIn = headers.get('WWW-Authenticate') ?? ''
  if (status === 401) return signIn.includes('resource_metadata') ? 'ready' : 'no_access'
  if (status >= 300 && status < 400) {
    const to = URL.parse(headers.get('Location') ?? '')
    return to?.hostname.endsWith('.cloudflareaccess.com') ? 'no_oauth' : 'unknown'
  }
  return status === 403 ? 'blocked' : 'unknown'
}

/**
 * Asks for the deck's own MCP address from outside, as an agent would before it signs in. The
 * request carries no sign-in, so it stops at Access.
 */
export const connectionCheck = definePageOnly({
  name: 'connection_check',
  title: 'Check that agents can reach the deck',
  description: 'Request the MCP address as several agents would.',
  input: z.object({}),
  output: z.object({
    agents: z.array(z.object({ name: z.string(), answer: z.enum(AGENT_ANSWERS) })),
  }),
  openWorld: true,
  async run(_input, { origin }) {
    const ask = async (userAgent: string): Promise<AgentAnswer> => {
      try {
        const response = await fetch(`${origin}/mcp`, {
          method: 'POST',
          headers: {
            'User-Agent': userAgent,
            'Content-Type': 'application/json',
            Accept: 'application/json, text/event-stream',
          },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
          redirect: 'manual',
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
        await response.body?.cancel()
        return readAnswer(response)
      } catch {
        return 'unknown'
      }
    }
    return {
      agents: await Promise.all(
        AGENTS.map(async ({ name, userAgent }) => ({ name, answer: await ask(userAgent) })),
      ),
    }
  },
})
