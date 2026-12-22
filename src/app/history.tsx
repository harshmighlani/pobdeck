import { useState } from 'react'
import { ErrorMessage, useAction } from './action.js'
import {
  runCommand,
  type Activity,
  type ChangeDetail,
  type RecordState,
  type TrashItem,
} from './api.js'
import { useCommand, useDeck } from './deck.js'
import { Dialog } from './dialog.js'
import { describe, formatTime } from './format.js'

export function HistoryDialog({ onClose }: { onClose: () => void }) {
  const log = useCommand<{ activity: Activity[] }>('activity_list', { limit: 50 })
  const trash = useCommand<{ items: TrashItem[] }>('trash_list', { limit: 50 })

  return (
    <Dialog title="History" side onClose={onClose}>
      {() => (
        <>
          <ErrorMessage error={log.error ?? trash.error} />
          <section className="grid gap-4" aria-labelledby="trash-title">
            <h3 id="trash-title" className="pds-card-title">
              Trash
            </h3>
            {trash.data?.items.length === 0 && <p className="pds-hint">The trash is empty.</p>}
            <ul className="grid gap-4">
              {trash.data?.items.map((item) => (
                <TrashEntry key={`${item.type} ${item.id}`} item={item} />
              ))}
            </ul>
          </section>
          <section className="grid gap-4" aria-labelledby="activity-title">
            <h3 id="activity-title" className="pds-card-title">
              Activity
            </h3>
            {log.data?.activity.length === 0 && (
              <p className="pds-hint">Nothing has changed yet.</p>
            )}
            <ol className="grid gap-6">
              {log.data?.activity.map((entry) => (
                <ActivityEntry key={entry.id} entry={entry} />
              ))}
            </ol>
          </section>
        </>
      )}
    </Dialog>
  )
}

function ActivityEntry({ entry }: { entry: Activity }) {
  const { refresh } = useDeck()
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
        <div key={change.id} className="pds-panel grid gap-3">
          {details.length > 1 && <p className="pds-label break-words">{change.title}</p>}
          <dl className="grid gap-3">
            {differences(change).map(({ name, before, after }) => (
              <div key={name}>
                <dt className="pds-label">{name}</dt>
                {before !== null && (
                  <dd className="break-words whitespace-pre-wrap">
                    <del>{before}</del>
                  </dd>
                )}
                {after !== null && <dd className="break-words whitespace-pre-wrap">{after}</dd>}
              </div>
            ))}
          </dl>
        </div>
      ))}
    </li>
  )
}

/** Lists each value as text by its path, such as `position y`. */
function flatten(value: unknown, path: string[] = []): [string, string][] {
  if (typeof value !== 'object' || value === null) return [[path.join(' '), String(value)]]
  return Object.entries(value).flatMap(([key, child]) =>
    // Count list items from one, as people do.
    flatten(child, [...path, Array.isArray(value) ? String(Number(key) + 1) : key]),
  )
}

const values = (state: RecordState | null) =>
  new Map(state ? flatten({ ...state.data, 'in the trash': state.inTrash ? 'yes' : 'no' }) : [])

/** What a change replaced. For something new, everything it started with. */
function differences(change: ChangeDetail) {
  const before = values(change.before)
  const after = values(change.after)
  return [...new Set([...before.keys(), ...after.keys()])]
    .map((name) => ({ name, before: before.get(name) ?? null, after: after.get(name) ?? null }))
    .filter((row) => row.before !== row.after)
}

function TrashEntry({ item }: { item: TrashItem }) {
  const { refresh } = useDeck()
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
