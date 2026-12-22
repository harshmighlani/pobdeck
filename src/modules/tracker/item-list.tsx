import { useState } from 'react'
import { useDeck } from '../../app/deck.js'
import { describeDate } from '../../app/format.js'
import { ItemDialog } from './item-dialog.js'
import { StatusLabel, type Item } from './items.js'

/** Opens one item at a time, from any list of them. */
export function useItemDialog(items: Item[]) {
  const [opened, setOpened] = useState<Item | 'new' | null>(null)
  const current = opened === 'new' ? undefined : items.find(({ id }) => id === opened?.id)
  const dialog = opened && (
    <ItemDialog
      item={opened === 'new' ? undefined : (current ?? opened)}
      groups={[...new Set(items.map(({ group }) => group))]}
      onClose={() => setOpened(null)}
    />
  )
  return { open: setOpened, dialog }
}

export function ItemList({ items, open }: { items: Item[]; open: (item: Item) => void }) {
  const { today } = useDeck()
  return (
    <ul className="deck-items">
      {items.map((item) => (
        <li key={item.id}>
          <button type="button" className="deck-item" onClick={() => open(item)}>
            <span className="deck-link-title">{item.title}</span>
            {item.headline && <span className="deck-item-text">{item.headline}</span>}
            <span className="pds-hint flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <StatusLabel status={item.status} />
              {item.date && <span>{describeDate(item.date, today)}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

export function groupItems(items: Item[]): [string, Item[]][] {
  return [...Map.groupBy(items, ({ group }) => group)].sort(([a], [b]) => a.localeCompare(b))
}
