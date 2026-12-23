import { useState } from 'react'
import type { AgentAnswer } from '../shared/setup.js'
import { ErrorMessage, useAction } from './action.js'
import { runCommand } from './api.js'

interface Answer {
  name: string
  answer: AgentAnswer
}

const SHORT: Record<AgentAnswer, string> = {
  ready: 'Can reach the sign-in',
  no_oauth: 'Cannot sign in',
  no_access: 'Not stopped by Access',
  blocked: 'Blocked',
  unknown: 'Could not be checked',
}
const ADVICE: Record<Exclude<AgentAnswer, 'ready'>, string> = {
  no_oauth:
    'Access protects the deck, but agents cannot sign in. In Zero Trust, edit the deck’s Access application and turn on Managed OAuth under Advanced settings.',
  no_access:
    'A request without a sign-in reached the deck, which refused it. Access should stop those first, so check that its application covers this address.',
  blocked:
    'Cloudflare is blocking some agents before they reach the sign-in. In the Cloudflare dashboard, open your domain, then Security, then Settings. Filter by Bot traffic, and allow agents under AI Crawler and Agent access policies. Bot Fight Mode and your own security rules can also block them.',
  unknown:
    'The deck could not ask for its own address, so this says nothing about whether agents can. Try again in a few minutes, or connect one.',
}

/** The address to give an agent, and a check that one can get as far as signing in. */
export function Connect() {
  const address = `${window.location.origin}/mcp`
  const [copied, setCopied] = useState(false)
  const [answers, setAnswers] = useState<Answer[] | null>(null)
  const copying = useAction()
  const checking = useAction()
  const problems = [...new Set(answers?.map(({ answer }) => answer))].filter(
    (answer) => answer !== 'ready',
  )

  return (
    <section className="grid gap-3">
      <h3 className="pds-card-title">Connect an agent</h3>
      <p>
        Add this address to your agent as an MCP server that uses OAuth. For one that should only
        read, add <code className="font-mono">/read</code> to the end.
      </p>
      <p className="deck-panel font-mono break-all">{address}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="pds-button pds-button-outline"
          onClick={() =>
            void copying.run(async () => {
              await navigator.clipboard.writeText(address)
              setCopied(true)
            })
          }
        >
          {copied ? 'Copied' : 'Copy address'}
        </button>
        <button
          type="button"
          className="pds-button pds-button-outline"
          disabled={checking.busy}
          onClick={() =>
            void checking.run(async () => {
              const { agents } = await runCommand<{ agents: Answer[] }>('connection_check')
              setAnswers(agents)
            })
          }
        >
          {checking.busy ? 'Checking…' : 'Check the connection'}
        </button>
      </div>
      <ErrorMessage error={copying.error ?? checking.error} />
      <div role="status" className="grid gap-3">
        {answers && (
          <ul className="grid gap-1">
            {answers.map(({ name, answer }) => (
              <li key={name} className="flex flex-wrap justify-between gap-x-4">
                <span>{name}</span>
                <span className="deck-label" data-colour={answer === 'ready' ? 'green' : 'amber'}>
                  {SHORT[answer]}
                </span>
              </li>
            ))}
          </ul>
        )}
        {problems.map((answer) => (
          <p key={answer} className="pds-hint">
            {ADVICE[answer]}
          </p>
        ))}
        {answers && problems.length === 0 && (
          <p className="pds-hint">
            If an agent still cannot connect, add its redirect address to the Access application.
            The README lists the ones for Claude, ChatGPT, Copilot and Muse.
          </p>
        )}
      </div>
    </section>
  )
}
