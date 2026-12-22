import { useState } from 'react'
import { ErrorMessage } from '../../app/action.js'
import { ViewLinks } from '../../app/filter-group.js'
import { Empty } from '../../app/empty.js'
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

  return (
    <>
      {error}
      <div className="flex flex-wrap items-center gap-2">
        <ViewLinks
          label="Statuses"
          current={status ?? ''}
          views={[
            { id: '', label: 'All', href: '#/tracker', count: items.length },
            ...OPEN_STATUSES.map((name) => ({
              id: name,
              label: STATUS_NAMES[name],
              href: `#/tracker/${name}`,
              count: counts[name],
            })),
          ]}
        />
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
          className="pds-button pds-button-primary"
          onClick={() => dialog.open('new')}
        >
          Track something
        </button>
      </div>
      {shown.length === 0 && (
        <Empty title={items.length === 0 ? 'Nothing is being tracked' : 'Nothing matches'}>
          {items.length === 0 && 'Ask an agent to keep an eye on something for you.'}
        </Empty>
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
        <details className="pds-card pds-card-lg">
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
