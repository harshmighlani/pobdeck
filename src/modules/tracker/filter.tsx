import { useEffect, useSyncExternalStore } from 'react'
import { ErrorMessage } from '../../app/action.js'
import type { Widget } from '../../app/api.js'
import { FilterGroup } from '../../app/filter-group.js'
import { OPEN_STATUSES } from '../../shared/tracker.js'
import { MAX_OPEN, STATUS_NAMES, useTracker } from './items.js'

export type Filter = 'all' | (typeof OPEN_STATUSES)[number]

/**
 * What each dashboard with a filter widget is showing. It is only a way of looking at the page, so
 * it is not saved, and leaving the dashboard clears it.
 */
const chosen = new Map<string, Filter>()
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((notify) => notify())
const subscribe = (notify: () => void) => {
  listeners.add(notify)
  return () => void listeners.delete(notify)
}

export function setFilter(dashboard: string, filter: Filter) {
  chosen.set(dashboard, filter)
  changed()
}

/** Undefined if the dashboard has no filter widget. */
export const useFilter = (dashboard: string) =>
  useSyncExternalStore(subscribe, () => chosen.get(dashboard))

export function FilterWidget({ widget: { dashboard } }: { widget: Widget }) {
  const filter = useFilter(dashboard) ?? 'all'
  const { data, error } = useTracker({ limit: MAX_OPEN })

  useEffect(() => {
    if (!chosen.has(dashboard)) setFilter(dashboard, 'all')
    return () => {
      chosen.delete(dashboard)
      changed()
    }
  }, [dashboard])

  if (!data) return <ErrorMessage error={error} />
  const { counts } = data
  const total = OPEN_STATUSES.reduce((sum, status) => sum + counts[status], 0)
  return (
    <FilterGroup
      label="Show tracked items"
      value={filter}
      onValueChange={(value) => setFilter(dashboard, value)}
      options={[
        { value: 'all', label: 'All', count: total },
        ...OPEN_STATUSES.map((status) => ({
          value: status,
          label: STATUS_NAMES[status],
          count: counts[status],
        })),
      ]}
    />
  )
}
