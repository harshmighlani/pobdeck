import { createContext, useContext, useEffect, useState, type ComponentType } from 'react'
import { CommandFailure, runCommand, type Widget } from './api.js'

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

const RETRY_MS = 10_000

/** Runs a read command, and again whenever the deck changes or a new day starts. */
export function useCommand<Result>(name: string, input: object = {}) {
  const { revision, today } = useDeck()
  const [data, setData] = useState<Result | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [tries, setTries] = useState(0)
  const body = JSON.stringify(input)

  useEffect(() => {
    let current = true
    let timer: ReturnType<typeof setTimeout> | undefined
    runCommand<Result>(name, JSON.parse(body)).then(
      (result) => {
        if (!current) return
        setData(result)
        setError(null)
      },
      (failure: Error) => {
        if (!current) return
        setError(failure)
        const code = failure instanceof CommandFailure ? failure.code : 'other'
        // Others would only be refused again.
        if (code === 'offline' || code === 'other') {
          timer = setTimeout(() => setTries((count) => count + 1), RETRY_MS)
        }
      },
    )
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [name, body, revision, today, tries])
  return {
    data,
    error: error && error.message,
    code: error instanceof CommandFailure ? error.code : null,
  }
}

export interface ModuleScreen {
  name: string
  title: string
  /** `path` is what follows the name in the address, such as `board` in `#/tasks/board`. */
  component: ComponentType<{ path: string }>
  /** True if it uses the whole width of the window. */
  wide?: boolean
}

/** What a module's `ui.tsx` exports: a component for each of its widget types. */
export interface ModuleUi {
  // Each component knows the settings of its own type, which the Worker has checked.
  widgets?: Record<string, ComponentType<{ widget: Widget<any> }>>
  /** Widget types that draw their own title, or none. */
  ownTitle?: string[]
  /** A page of its own at `#/name`, linked beside the dashboards. */
  screen?: ModuleScreen
  /** How the search palette opens each of its record types, by name. */
  results?: Record<string, ResultType>
  /** What the search palette can add from the text typed there. */
  quickAdd?: QuickAdd[]
  /** Inputs that its widget settings name with `editor`. */
  editors?: Record<string, SettingEditor>
  /** Its things that text can link to, for the editor. */
  linkTargets?: LinkTargets
  /** Keeps a picture that is put in some text, and says where it is. */
  addPicture?: (file: File) => Promise<string>
  /** Makes a task of some words in a text, and says where it is. */
  makeTask?: (title: string, notes: string) => Promise<string>
  /** Its page for a date, linked from the calendar. */
  dayPage?: { label: string; address: (date: string) => string }
  /** Files for the download of everything, in a form that other apps can use. */
  exportFiles?: ExportFiles
}

export interface ExportedRecord {
  id: string
  deletedAt: string | null
  data: Record<string, unknown>
}
/** `pictures` gives the path of each picture in the download, by its id. */
export type ExportFiles = (
  records: Record<string, ExportedRecord[]>,
  pictures: Map<string, string>,
) => { path: string; text: string }[]

export interface LinkTargets {
  label: string
  load: () => Promise<{ title: string; address: string }[]>
  /** Adds one. The address is known at once, and `done` says when it is there. */
  create?: (title: string) => { address: string; done: Promise<unknown> }
}

/** An input for one widget setting. The label and hint are drawn around it. */
export type SettingEditor = ComponentType<{
  id: string
  value: string
  onChange: (value: string) => void
  required: boolean
}>

export interface ResultType {
  label: string
  /** Shows one record. Open while it is on the page. */
  dialog?: ComponentType<{ id: string; onClose: () => void }>
  /** In place of a dialog: the address of the record's own page. */
  address?: (id: string) => string
}

export interface QuickAdd {
  /** Such as “Add task”. */
  label: string
  /** Lower comes first. Enter adds the first when nothing is found. */
  order: number
  maxLength: number
  /** Can give words for the owner in place of “Added”. */
  add: (text: string) => Promise<unknown>
}
