import { ErrorMessage } from '../../app/action.js'
import type { Widget } from '../../app/api.js'
import type { ModuleUi } from '../../app/deck.js'
import { LoadRecord } from '../../app/record.js'
import { ItemDialog } from './item-dialog.js'
import { groupItems, ItemList, useItemDialog } from './item-list.js'
import { MAX_OPEN, saveItem, useTracker, type ItemFields } from './items.js'
import { TrackerScreen } from './screen.js'

const NAMED = 2

function AttentionWidget() {
  const { data, error } = useTracker({ status: 'needs_you', limit: MAX_OPEN })
  if (!data) return <ErrorMessage error={error} />
  const { items } = data
  if (items.length === 0) return <p>Nothing needs your attention.</p>
  const names = items.slice(0, NAMED).map(({ title }) => title)
  if (items.length > NAMED) names.push(`${items.length - NAMED} more`)
  return (
    <div className="deck-attention">
      <div className="min-w-0">
        <p className="pds-card-title">
          {items.length === 1
            ? '1 thing needs your attention'
            : `${items.length} things need your attention`}
        </p>
        <p className="break-words">{names.join(' · ')}</p>
      </div>
      <a href="#/tracker/needs_you" className="pds-button pds-button-primary">
        Review
      </a>
    </div>
  )
}

function ItemsWidget({ widget }: { widget: Widget<{ status: string; group: string }> }) {
  const { status, group } = widget.settings
  const { data, error } = useTracker({ status, limit: MAX_OPEN, ...(group && { group }) })
  const dialog = useItemDialog(data?.items ?? [])
  if (!data) return <ErrorMessage error={error} />
  return (
    <div className="grid gap-4">
      <ErrorMessage error={error} />
      {data.items.length === 0 && <p className="pds-hint">Nothing here.</p>}
      {groupItems(data.items).map(([name, members]) => (
        <section key={name} className="grid gap-1">
          {!group && <h3 className="pds-label">{name}</h3>}
          <ItemList items={members} open={dialog.open} />
        </section>
      ))}
      {dialog.dialog}
    </div>
  )
}

function ItemResult({ id, onClose }: { id: string; onClose: () => void }) {
  const { data } = useTracker({ limit: 1 })
  return (
    <LoadRecord<ItemFields> type="tracked item" id={id} onClose={onClose}>
      {(item) => (
        <ItemDialog
          item={item}
          groups={data?.groups.map(({ name }) => name) ?? []}
          onClose={onClose}
        />
      )}
    </LoadRecord>
  )
}

export default {
  widgets: { tracker_attention: AttentionWidget, tracker_items: ItemsWidget },
  screen: { name: 'tracker', title: 'Tracker', component: TrackerScreen },
  results: { 'tracked item': { label: 'Tracked item', dialog: ItemResult } },
  quickAdd: [{ label: 'Track', order: 3, maxLength: 100, add: (title) => saveItem({ title }) }],
} satisfies ModuleUi
