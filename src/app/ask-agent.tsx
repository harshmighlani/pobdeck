import { useId, useState } from 'react'
import { ErrorMessage, useAction } from './action.js'
import type { AgentEmailSettings } from './agent-email.js'
import { runCommand } from './api.js'
import { useCommand, useDeck } from './deck.js'

/** A message the owner can change, then email to their agent or copy into a chat with it. */
export function AskAgent({
  request,
  about,
}: {
  request: string
  about: { type: string; id: string }
}) {
  const id = useId()
  const { refresh } = useDeck()
  const { data: email } = useCommand<AgentEmailSettings>('agent_email_read')
  const [text, setText] = useState(request)
  const [done, setDone] = useState('')
  const sending = useAction()
  const copying = useAction()
  const ready = email !== null && email.canSend && email.to !== ''
  const agent = email?.name || 'your agent'

  const send = () => {
    setDone('')
    void sending.run(async () => {
      await runCommand('agent_email_send', { text, about })
      setDone(`Sent to ${agent}.`)
      await refresh()
    })
  }
  const copy = () => {
    setDone('')
    void copying.run(async () => {
      try {
        await navigator.clipboard.writeText(text)
      } catch {
        throw new Error('Your browser did not allow copying. Select the text and copy it instead.')
      }
      setDone('Copied. Paste it into your chat.')
    })
  }

  return (
    <section className="grid gap-2">
      <label htmlFor={id} className="pds-label">
        Ask {agent}
      </label>
      <textarea
        id={id}
        className="pds-input pds-textarea"
        rows={3}
        maxLength={4000}
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          setDone('')
        }}
      />
      <ErrorMessage error={sending.error ?? copying.error} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {ready && (
          <button
            type="button"
            className="pds-button pds-button-outline"
            disabled={sending.busy || text.trim() === ''}
            onClick={send}
          >
            {sending.busy ? 'Sending…' : `Email ${agent}`}
          </button>
        )}
        <button
          type="button"
          className={`pds-button ${ready ? '' : 'pds-button-outline'}`}
          disabled={sending.busy}
          onClick={copy}
        >
          Copy request
        </button>
        <span className="pds-hint" role="status">
          {done}
        </span>
      </div>
      {email && (
        <p className="pds-hint">
          {ready
            ? `The email also says which item this is about, and asks ${agent} to delete it afterwards.`
            : 'To send it from here, set up email to your agent in Settings.'}
        </p>
      )}
    </section>
  )
}
