import { useState, type FormEvent } from 'react'
import { ErrorMessage, useAction } from './action.js'
import { runCommand } from './api.js'
import { useCommand, useDeck } from './deck.js'
import { Field } from './fields.js'

export interface AgentEmailSettings {
  /** What the owner calls the agent. */
  name: string
  to: string
  from: string
  version: number
  /** False if this deployment has no email binding. */
  canSend: boolean
}

const GUIDE = 'https://github.com/paulobrien/pobdeck#email-your-agent'

/** Where messages to the agent go, for one that takes instructions by email. */
export function AgentEmail() {
  const { data, error } = useCommand<AgentEmailSettings>('agent_email_read')
  return (
    <section className="grid gap-3">
      <h3 className="pds-card-title">Email your agent</h3>
      <p className="pds-hint">
        If your agent has its own email address, the deck can send it the requests on tracked items.
        They must come from an address the agent accepts as yours, on a domain you have set up for
        sending in Cloudflare.{' '}
        <a className="deck-link" href={GUIDE} target="_blank" rel="noopener noreferrer">
          How to set it up
        </a>
      </p>
      <ErrorMessage error={error} />
      {data && !data.canSend && (
        <p className="pds-hint">
          This deployment cannot send email yet. Deploy the newest version first.
        </p>
      )}
      {data?.canSend && <AgentEmailForm key={data.version} saved={data} />}
    </section>
  )
}

function AgentEmailForm({ saved }: { saved: AgentEmailSettings }) {
  const { refresh } = useDeck()
  const [name, setName] = useState(saved.name)
  const [to, setTo] = useState(saved.to)
  const [from, setFrom] = useState(saved.from)
  const [sent, setSent] = useState(false)
  const saving = useAction()
  const testing = useAction()
  const changed = name !== saved.name || to !== saved.to || from !== saved.from
  const busy = saving.busy || testing.busy

  function submit(event: FormEvent) {
    event.preventDefault()
    void saving.run(async () => {
      await runCommand('agent_email_update', { version: saved.version, name, to, from })
      await refresh()
    })
  }
  const test = () => {
    setSent(false)
    void testing.run(async () => {
      await runCommand('agent_email_send', {
        text: 'This is a test from my deck. There is nothing to do. Please tell me that it arrived.',
      })
      setSent(true)
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="Agent’s name">
        {(id) => (
          <input
            id={id}
            className="pds-input"
            maxLength={40}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Agent’s email address">
          {(id) => (
            <input
              id={id}
              type="email"
              className="pds-input"
              autoComplete="off"
              required={from !== ''}
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          )}
        </Field>
        <Field label="Send from">
          {(id) => (
            <input
              id={id}
              type="email"
              className="pds-input"
              autoComplete="off"
              required={to !== ''}
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          )}
        </Field>
      </div>
      <ErrorMessage error={saving.error ?? testing.error} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="submit" className="pds-button pds-button-outline" disabled={busy || !changed}>
          {saving.busy ? 'Saving…' : 'Save addresses'}
        </button>
        {saved.to !== '' && (
          <button type="button" className="pds-button" disabled={busy || changed} onClick={test}>
            {testing.busy ? 'Sending…' : 'Send a test'}
          </button>
        )}
        <span className="pds-hint" role="status">
          {sent && 'Sent. Ask your agent if it arrived.'}
        </span>
      </div>
    </form>
  )
}
