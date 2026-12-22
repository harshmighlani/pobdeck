import { inTree, usePages } from './notes.js'

export function ParentPicker({
  id,
  child,
  value,
  onChange,
}: {
  id: string
  child: string | undefined
  value: string | null
  onChange: (value: string | null) => void
}) {
  const { data } = usePages()
  const tree = inTree(data?.pages ?? [])
  // A page cannot go inside itself, nor inside the ones it holds, which follow it.
  const own = tree.findIndex((page) => page.id === child)
  const following = tree.slice(own + 1)
  const next = following.findIndex(({ depth }) => depth <= (tree[own]?.depth ?? 0))
  const held = own < 0 ? 0 : 1 + (next < 0 ? following.length : next)
  const allowed = tree.toSpliced(Math.max(own, 0), held)
  return (
    <select
      id={id}
      className="pds-input"
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value || null)}
    >
      <option value="">No other note</option>
      {value !== null && !allowed.some((page) => page.id === value) && (
        <option value={value}>{data ? 'Deleted' : 'Loading…'}</option>
      )}
      {allowed.map(({ id, title, depth }) => (
        <option key={id} value={id}>
          {'\u2003'.repeat(depth) + title}
        </option>
      ))}
    </select>
  )
}
