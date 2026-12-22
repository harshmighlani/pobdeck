import { useState } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { type Activity, type ChangeDetail } from '../../app/api.js'
import { useCommand } from '../../app/deck.js'
import { Dialog } from '../../app/dialog.js'
import { describe, formatTime } from '../../app/format.js'
import { Markdown } from '../../app/markdown.js'
import { compare } from '../../shared/merge.js'
import type { Content } from './saving.js'

const SHOWN = 100

const contentOf = (data: Record<string, unknown>): Content => ({
  title: String(data.title ?? ''),
  text: String(data.text ?? ''),
  icon: String(data.icon ?? ''),
  cover: (data.cover as string | null | undefined) ?? null,
})

/** Every version of one note, newest first, with what changed in each. */
export function NoteHistory({
  id,
  onBringBack,
  onClose,
}: {
  id: string
  onBringBack: (content: Content) => Promise<void>
  onClose: () => void
}) {
  const { data, error } = useCommand<{ activity: Activity[] }>('activity_list', {
    recordId: id,
    limit: SHOWN,
  })
  const [chosen, setChosen] = useState<string | null>(null)
  return (
    <Dialog title="History of this note" side onClose={onClose}>
      {(close) => (
        <>
          <ErrorMessage error={error} />
          <ol className="deck-rows">
            {data?.activity.map((entry, index) => (
              <li key={entry.id} className="grid gap-3">
                <button
                  type="button"
                  className="deck-text-button"
                  aria-expanded={chosen === entry.id}
                  onClick={() => setChosen(chosen === entry.id ? null : entry.id)}
                >
                  <span className="pds-label">{formatTime(entry.at)}</span>
                  <br />
                  <span className="pds-hint">
                    {entry.summary} · {describe(entry.by)}
                    {index === 0 && ' · Now'}
                  </span>
                </button>
                {chosen === entry.id && (
                  <Version
                    entry={entry.id}
                    note={id}
                    isCurrent={index === 0}
                    onBringBack={async (content) => {
                      await onBringBack(content)
                      close()
                    }}
                  />
                )}
              </li>
            ))}
          </ol>
          {data?.activity.length === SHOWN && (
            <p className="pds-hint">Only the last {SHOWN} changes are listed.</p>
          )}
        </>
      )}
    </Dialog>
  )
}

function Version({
  entry,
  note,
  isCurrent,
  onBringBack,
}: {
  entry: string
  note: string
  isCurrent: boolean
  onBringBack: (content: Content) => Promise<void>
}) {
  const { data, error } = useCommand<{ activity: { changes: ChangeDetail[] } }>('activity_get', {
    id: entry,
  })
  const { busy, error: failed, run } = useAction()
  const [whole, setWhole] = useState(false)
  const change = data?.activity.changes.find(({ id }) => id === note)
  if (!change) return <ErrorMessage error={error} />
  const before = change.before && contentOf(change.before.data)
  const after = contentOf(change.after.data)
  const blocks = compare(before?.text ?? '', after.text)
  const isChanged = (block: (typeof blocks)[number]) => block.from.join() !== block.to.join()

  return (
    <div className="deck-panel grid gap-3">
      <ErrorMessage error={failed} />
      {whole ? (
        <>
          {after.title && <h3 className="pds-card-title">{after.title}</h3>}
          <Markdown text={after.text} />
        </>
      ) : (
        <>
          {before && before.title !== after.title && (
            <p className="break-words">
              Title: {before.title && <del>{before.title}</del>} <ins>{after.title || 'None'}</ins>
            </p>
          )}
          {!blocks.some(isChanged) && <p className="pds-hint">The words did not change.</p>}
          {blocks.filter(isChanged).map(({ from, to }, index) => (
            <div key={index} className="grid gap-2">
              {before && from.length > 0 && (
                <del className="deck-diff" aria-label="Before">
                  <Markdown text={from.join('\n\n')} />
                </del>
              )}
              {to.length > 0 && (
                <ins className="deck-diff" aria-label="After">
                  <Markdown text={to.join('\n\n')} />
                </ins>
              )}
            </div>
          ))}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {!isCurrent && (
          <button
            type="button"
            className="pds-button pds-button-sm pds-button-outline"
            disabled={busy}
            onClick={() => void run(() => onBringBack(after))}
          >
            {busy ? 'Bringing back…' : 'Bring back this version'}
          </button>
        )}
        <button
          type="button"
          className="pds-button pds-button-sm"
          aria-pressed={whole}
          onClick={() => setWhole(!whole)}
        >
          {whole ? 'Show what changed' : 'Show the whole note'}
        </button>
      </div>
    </div>
  )
}
