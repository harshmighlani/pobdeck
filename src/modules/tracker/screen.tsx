import { useState } from 'react'
import { ErrorMessage } from '../../app/action.js'
import { Heading } from '../../app/icons.js'
import { OPEN_STATUSES } from '../../shared/tracker.js'
import { groupItems, ItemList, useItemDialog } from './item-list.js'
import { groupLook, MAX_OPEN, STATUS_NAMES, useTracker, type Item } from './items.js'

const DONE_SHOWN = 20

const contains = (item: Item, words: string[]) => {
  const text = [item.title, item.group, item.headline, item.details, item.source]
    .join(' ')
    .toLowerCase()
  return words.every((word) => text.includes(word))
}

export function TrackerScreen({ path }: { path: string }) {
  const [query, setQuery] = useState('')
  const open = useTracker({ limit: MAX_OPEN })
  const done = useTracker({ status: 'done', limit: DONE_SHOWN })
  const items = open.data?.items ?? []
  const dialog = useItemDialog([...items, ...(done.data?.items ?? [])])
  const error = <ErrorMessage error={open.error ?? done.error} />
  if (!open.data || !done.data) return error

  const { counts } = open.data
  const status = OPEN_STATUSES.find((name) => name === path)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = items.filter((item) => (!status || item.status === status) && contains(item, words))
  const filters = [
    { path: '', label: 'All', count: items.length },
    ...OPEN_STATUSES.map((name) => ({
      path: `/${name}`,
      label: STATUS_NAMES[name],
      count: counts[name],
    })),
  ]

  return (
    <>
      {error}
      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Statuses">
          <ul className="flex flex-wrap gap-1">
            {filters.map(({ path: to, label, count }) => (
              <li key={to}>
                <a
                  href={`#/tracker${to}`}
                  className="pds-button pds-button-sm deck-toggle"
                  aria-current={to === (status ? `/${status}` : '') ? 'page' : undefined}
                >
                  {label} {count}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <input
          type="search"
          className="pds-input deck-filter"
          aria-label="Search tracked items"
          placeholder="Search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button
          type="button"
          className="pds-button pds-button-outline"
          onClick={() => dialog.open('new')}
        >
          Track something
        </button>
      </div>
      {shown.length === 0 && (
        <p className="pds-card">
          {items.length === 0
            ? 'Nothing is being tracked. Ask an agent to keep an eye on something for you.'
            : 'Nothing matches.'}
        </p>
      )}
      <div className="deck-groups">
        {groupItems(shown).map(([group, members]) => (
          <section key={group} className="pds-card pds-card-lg grid gap-4">
            <Heading {...groupLook(group)} count={members.length}>
              {group}
            </Heading>
            <ItemList items={members} open={dialog.open} />
          </section>
        ))}
      </div>
      {!status && words.length === 0 && done.data.items.length > 0 && (
        <details className="pds-card px-6">
          <summary className="deck-summary">Recently done</summary>
          <div className="pt-3">
            <ItemList items={done.data.items} open={dialog.open} />
          </div>
        </details>
      )}
      {dialog.dialog}
    </>
  )
}
