import { createContext, useContext, useEffect, useState, type ComponentType } from 'react'
import { runCommand, type Widget } from './api.js'

interface DeckState {
  /** Changes whenever anything in the deck does. */
  revision: number
  /** Loads the latest deck. Call it after a command that writes. */
  refresh: () => Promise<void>
}

export const DeckContext = createContext<DeckState>({ revision: 0, refresh: async () => {} })
export const useDeck = () => useContext(DeckContext)

/** Runs a read command, and again whenever the deck changes. */
export function useCommand<Result>(name: string, input: object = {}) {
  const { revision } = useDeck()
  const [data, setData] = useState<Result | null>(null)
  const [error, setError] = useState<string | null>(null)
  const body = JSON.stringify(input)

  useEffect(() => {
    let current = true
    runCommand<Result>(name, JSON.parse(body)).then(
      (result) => {
        if (!current) return
        setData(result)
        setError(null)
      },
      (failure: Error) => {
        if (current) setError(failure.message)
      },
    )
    return () => {
      current = false
    }
  }, [name, body, revision])
  return { data, error }
}

/** What a module's `ui.tsx` exports: a component for each of its widget types. */
export interface ModuleUi {
  // Each component knows the settings of its own type, which the Worker has checked.
  widgets?: Record<string, ComponentType<{ widget: Widget<any> }>>
}
