import { inTree, usePages } from './notes.js'

/** Chooses the note that others go inside. */
export function ParentPicker({
  id,
  children,
  value,
  choose = false,
  onChange,
}: {
  id?: string
  /** What is moving, which cannot go inside itself. */
  children: string[]
  value: string | null
  /** True if nothing is chosen yet, so that the top is a choice too. */
  choose?: boolean
  onChange: (value: string | null) => void
}) {
  const { data } = usePages()
  const barred = new Set(children)
  const allowed = inTree(data?.pages ?? []).filter(({ id, parent, archived }) => {
    // A note comes after the one that holds it, so those inside are barred in turn.
    if (parent !== null && barred.has(parent)) barred.add(id)
    return !barred.has(id) && (!archived || id === value)
  })
  return (
    <select
      id={id}
      className="pds-input"
      value={choose ? 'choose' : (value ?? '')}
      onChange={(event) => onChange(event.target.value || null)}
    >
      {choose && <option value="choose">Choose…</option>}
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
