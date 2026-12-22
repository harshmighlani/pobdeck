import { useState } from 'react'
import { ErrorMessage, useAction } from './action.js'
import { runCommand, type Activity, type ChangeDetail, type TrashItem } from './api.js'
import { describe, formatTime } from './format.js'

interface Refreshes {
  refresh: () => Promise<void>
}

export function ActivityEntry({ entry, refresh }: { entry: Activity } & Refreshes) {
  const [details, setDetails] = useState<ChangeDetail[] | null>(null)
  const { busy, error, run } = useAction()
  const title = entry.changes.map((change) => change.title).join(', ')

  const undo = () =>
    run(async () => {
      await runCommand('undo', { activityId: entry.id })
      await refresh()
    })
  const toggleDetails = () =>
    details
      ? setDetails(null)
      : void run(async () => {
          const result = await runCommand<{ activity: { changes: ChangeDetail[] } }>(
            'activity_get',
            { id: entry.id },
          )
          setDetails(result.activity.changes)
        })

  return (
    <li className="grid gap-1">
      <p className="pds-label">{entry.summary}</p>
      <p className="break-words">{title}</p>
      <p className="pds-hint break-words">
        {describe(entry.by)} · {formatTime(entry.at)}
      </p>
      <ErrorMessage error={error} />
      <div className="flex gap-2">
        {entry.canUndo && (
          <button
            type="button"
            className="pds-button pds-button-sm pds-button-outline"
            aria-label={`Undo: ${entry.summary}, ${title}`}
            disabled={busy}
            onClick={undo}
          >
            Undo
          </button>
        )}
        <button
          type="button"
          className="pds-button pds-button-sm"
          aria-expanded={details !== null}
          aria-label={`Details: ${entry.summary}, ${title}`}
          onClick={toggleDetails}
        >
          {details ? 'Hide details' : 'Details'}
        </button>
      </div>
      {details?.map((change) => (
        <dl key={change.id} className="pds-panel grid gap-2">
          <dt className="pds-label">Before</dt>
          <dd className="break-words whitespace-pre-wrap">{showState(change.before)}</dd>
          <dt className="pds-label">After</dt>
          <dd className="break-words whitespace-pre-wrap">{showState(change.after)}</dd>
        </dl>
      ))}
    </li>
  )
}

function showState(state: ChangeDetail['before']): string {
  if (state === null) return 'Did not exist'
  const { text } = state.data
  const content = typeof text === 'string' ? text : JSON.stringify(state.data, null, 2)
  return state.inTrash ? `In the trash: ${content}` : content
}

export function TrashEntry({ item, refresh }: { item: TrashItem } & Refreshes) {
  const { busy, error, run } = useAction()
  const restore = () =>
    run(async () => {
      await runCommand('trash_restore', { type: item.type, id: item.id })
      await refresh()
    })

  return (
    <li className="grid gap-1">
      <p className="break-words">{item.title}</p>
      <p className="pds-hint break-words">
        Deleted by {describe(item.deletedBy)} · {formatTime(item.deletedAt)}
      </p>
      <ErrorMessage error={error} />
      <button
        type="button"
        className="pds-button pds-button-sm pds-button-outline justify-self-start"
        aria-label={`Restore: ${item.title}`}
        disabled={busy}
        onClick={restore}
      >
        Restore
      </button>
    </li>
  )
}
