import { ErrorMessage } from '../../app/action.js'
import type { Widget } from '../../app/api.js'
import type { ModuleUi } from '../../app/deck.js'
import { Heading, Icon } from '../../app/icons.js'
import { LoadRecord } from '../../app/record.js'
import { FilterWidget, setFilter, useFilter } from './filter.js'
import { ItemDialog } from './item-dialog.js'
import { groupItems, ItemList, useItemDialog } from './item-list.js'
import { groupLook, MAX_OPEN, saveItem, useTracker, type ItemFields } from './items.js'
import { TrackerScreen } from './screen.js'

const NAMED = 2

function AttentionWidget({ widget: { dashboard } }: { widget: Widget }) {
  const { data, error } = useTracker({ status: 'needs_you', limit: MAX_OPEN })
  const filter = useFilter(dashboard)
  if (!data) return <ErrorMessage error={error} />
  const { items } = data
  if (items.length === 0) return <p>Nothing needs your attention.</p>
  const names = items.slice(0, NAMED).map(({ title }) => title)
  if (items.length > NAMED) names.push(`${items.length - NAMED} more`)
  const label = `Review ${items.length}`
  return (
    <div className="pds-banner">
      <span className="pds-banner-icon">
        <Icon name="bell" />
      </span>
      <div className="pds-banner-text">
        <p className="pds-banner-title">
          {items.length === 1
            ? '1 thing needs your attention'
            : `${items.length} things need your attention`}
        </p>
        <p>{names.join(' · ')}</p>
      </div>
      {filter === undefined ? (
        <a href="#/tracker/needs_you" className="pds-button pds-banner-action">
          {label}
        </a>
      ) : (
        <button
          type="button"
          className="pds-button pds-banner-action"
          aria-pressed={filter === 'needs_you'}
          onClick={() => setFilter(dashboard, 'needs_you')}
        >
          {label}
        </button>
      )}
    </div>
  )
}

function ItemsWidget({ widget }: { widget: Widget<{ status: string; group: string }> }) {
  const { status, group } = widget.settings
  const { data, error } = useTracker({ status, limit: MAX_OPEN, ...(group && { group }) })
  const filter = useFilter(widget.dashboard) ?? 'all'
  const items = data?.items.filter((item) => filter === 'all' || item.status === filter)
  const dialog = useItemDialog(data?.items ?? [])
  const title = widget.title || group
  const look = group ? groupLook(group) : undefined
  return (
    <div className="grid gap-4">
      {title && (
        <Heading
          icon={widget.icon ?? look?.icon}
          colour={widget.colour ?? look?.colour}
          count={items?.length}
        >
          {title}
        </Heading>
      )}
      <ErrorMessage error={error} />
      {items?.length === 0 &&
        (filter === 'all' ? (
          <p className="pds-hint">Nothing here.</p>
        ) : (
          <p className="pds-hint" data-hides-widget>
            Nothing matches the filter.
          </p>
        ))}
      {items && group && <ItemList items={items} open={dialog.open} />}
      {items && !group && (
        <div className="deck-tracked-groups">
          {groupItems(items).map(([name, members]) => (
            <section key={name} className="deck-tracked-group">
              <Heading level={3} {...groupLook(name)} count={members.length}>
                {name}
              </Heading>
              <ItemList items={members} open={dialog.open} />
            </section>
          ))}
        </div>
      )}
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
  widgets: {
    tracker_attention: AttentionWidget,
    tracker_items: ItemsWidget,
    tracker_filter: FilterWidget,
  },
  ownTitle: ['tracker_attention', 'tracker_items', 'tracker_filter'],
  screen: { name: 'tracker', title: 'Tracker', component: TrackerScreen },
  results: { 'tracked item': { label: 'Tracked item', dialog: ItemResult } },
  quickAdd: [{ label: 'Track', order: 3, maxLength: 100, add: (title) => saveItem({ title }) }],
} satisfies ModuleUi
