import type { ReactNode } from 'react'
import { ErrorMessage } from './action.js'
import type { Actor } from './api.js'
import { useCommand } from './deck.js'
import { Dialog } from './dialog.js'

export type Loaded<Data> = Data & {
  id: string
  version: number
  updatedAt: string
  updatedBy: Actor
}

/** Loads one record of any type, then shows it with `children`. */
export function LoadRecord<Data>({
  type,
  id,
  onClose,
  children,
}: {
  type: string
  id: string
  onClose: () => void
  children: (record: Loaded<Data>) => ReactNode
}) {
  const { data: found, error } = useCommand<Loaded<{ data: Data }>>('record_read', { type, id })
  if (found) {
    const { data, ...record } = found
    return children({ ...data, ...record })
  }
  return (
    error !== null && (
      <Dialog title="This could not be opened" onClose={onClose}>
        {() => <ErrorMessage error={error} />}
      </Dialog>
    )
  )
}
