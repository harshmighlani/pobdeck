import { createContext, useContext, useEffect, useState, type ComponentType } from 'react'
import { runCommand, type Widget } from './api.js'

interface DeckState {
  /** Changes whenever anything in the deck does. */
  revision: number
  /** The owner's date, which depends on their time zone and when their day starts. */
  today: string
  /** Loads the latest deck. Call it after a command that writes. */
  refresh: () => Promise<void>
}

export const DeckContext = createContext<DeckState>({
  revision: 0,
  today: '',
  refresh: async () => {},
})
export const useDeck = () => useContext(DeckContext)

/** Runs a read command, and again whenever the deck changes or a new day starts. */
export function useCommand<Result>(name: string, input: object = {}) {
  const { revision, today } = useDeck()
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
  }, [name, body, revision, today])
  return { data, error }
}

export interface ModuleScreen {
  name: string
  title: string
  /** `path` is what follows the name in the address, such as `board` in `#/tasks/board`. */
  component: ComponentType<{ path: string }>
}

/** What a module's `ui.tsx` exports: a component for each of its widget types. */
export interface ModuleUi {
  // Each component knows the settings of its own type, which the Worker has checked.
  widgets?: Record<string, ComponentType<{ widget: Widget<any> }>>
  /** A page of its own at `#/name`, linked beside the dashboards. */
  screen?: ModuleScreen
}
