import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { ErrorMessage, useAction } from './action.js'
import { runCommand } from './api.js'
import { useDeck } from './deck.js'
import { Dialog } from './dialog.js'
import { quickAdds, resultTypes } from './modules.js'

const SEARCH_DELAY_MS = 150
const SHOWN = 20
// The limits of the search command.
const MAX_WORDS = 8
const MAX_QUERY = 200
const MAX_LENGTH = 4000

/** A page or an action that the palette can find by its name. */
export interface Destination {
  /** Two pages can have the same name. */
  id: string
  label: string
  kind: 'Page' | 'Action'
  go: () => void
}
export interface Result {
  type: string
  id: string
  title: string
  excerpt: string
}
interface Option {
  key: string
  label: string
  hint: string
  detail?: string
  choose: () => void
}

const CORE_TYPES: Record<string, string> = {
  dashboard: 'Dashboard',
  widget: 'Widget',
  theme: 'Theme',
}
const typeLabel = (type: string) => CORE_TYPES[type] ?? resultTypes[type]?.label

const wordsIn = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean)
const hasWords = (text: string, words: string[]) =>
  words.every((word) => text.toLowerCase().includes(word))

export function Palette({
  destinations,
  openResult,
  onClose,
}: {
  destinations: Destination[]
  openResult: (result: Result) => void
  onClose: () => void
}) {
  // Runs once the palette has closed, so that focus is not taken back from what it opens.
  const [next] = useState<{ run?: () => void }>({})
  return (
    <Dialog
      title="Search"
      onClose={() => {
        onClose()
        next.run?.()
      }}
    >
      {(close) => (
        <Search
          destinations={destinations}
          openResult={openResult}
          leave={(run) => {
            next.run = run
            close()
          }}
        />
      )}
    </Dialog>
  )
}

/** Searches shortly after typing stops. `ready` is false while the answer is for older text. */
function useSearch(text: string) {
  const { revision } = useDeck()
  const query = wordsIn(text).slice(0, MAX_WORDS).join(' ').slice(0, MAX_QUERY).trim()
  const [found, setFound] = useState<{ query: string; results: Result[]; error: string | null }>({
    query: '',
    results: [],
    error: null,
  })

  useEffect(() => {
    if (!query) return
    let current = true
    const timer = setTimeout(async () => {
      try {
        const input = { query, limit: SHOWN }
        const { results } = await runCommand<{ results: Result[] }>('search', input)
        if (current) setFound({ query, results, error: null })
      } catch (failure) {
        if (current) setFound({ query, results: [], error: (failure as Error).message })
      }
    }, SEARCH_DELAY_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [query, revision])

  if (!query) return { results: [], error: null, ready: true }
  // Something found by its name is more likely to be wanted than something that mentions it.
  const words = wordsIn(query)
  const byName = (result: Result) => Number(!hasWords(result.title, words))
  return {
    results: found.results
      .filter(({ type }) => typeLabel(type))
      .toSorted((a, b) => byName(a) - byName(b)),
    error: found.error,
    ready: found.query === query,
  }
}

function Search({
  destinations,
  openResult,
  leave,
}: {
  destinations: Destination[]
  openResult: (result: Result) => void
  leave: (run: () => void) => void
}) {
  const listId = useId()
  const box = useRef<HTMLInputElement>(null)
  const { refresh } = useDeck()
  const [text, setText] = useState('')
  const [active, setActive] = useState<string | null>(null)
  const [entered, setEntered] = useState(false)
  const [added, setAdded] = useState('')
  const { busy, error, run } = useAction()
  const { results, error: searchError, ready } = useSearch(text)
  const words = wordsIn(text)
  const typed = text.trim()

  const options: Option[] = [
    ...destinations
      .filter(({ label }) => hasWords(label, words))
      .map(({ id, label, kind, go }) => ({
        key: `${kind} ${id}`,
        label,
        hint: kind,
        choose: () => leave(go),
      })),
    ...(typed ? results : [])
      // Dashboards are already listed as pages.
      .filter(({ type, title }) => type !== 'dashboard' || !hasWords(title, words))
      .map((result) => ({
        key: `${result.type} ${result.id}`,
        label: result.title,
        hint: typeLabel(result.type)!,
        ...(!hasWords(result.title, words) && { detail: result.excerpt }),
        choose: () => leave(() => openResult(result)),
      })),
    ...(typed ? quickAdds : [])
      .filter(({ maxLength }) => typed.length <= maxLength)
      .map(({ label, add }) => ({
        key: label,
        label: `${label}: “${typed}”`,
        hint: 'New',
        choose: () =>
          void run(async () => {
            const said = await add(typed)
            setAdded(typeof said === 'string' && said ? said : `Added “${typed}”.`)
            // Something else may have been typed meanwhile.
            if (box.current?.value.trim() === typed) change('')
            await refresh()
          }),
      })),
  ]
  const index = Math.max(
    options.findIndex(({ key }) => key === active),
    0,
  )
  const current = options[index]
  const optionId = (at: number) => `${listId}-${at}`

  function change(value: string) {
    setText(value)
    setActive(null)
    setEntered(false)
  }

  // Enter pressed before the results arrive waits for them, rather than adding something new.
  useEffect(() => {
    if (!entered || !ready || busy) return
    setEntered(false)
    current?.choose()
  }, [entered, ready, busy, current])

  useEffect(() => {
    document.getElementById(`${listId}-${index}`)?.scrollIntoView({ block: 'nearest' })
  }, [listId, index])

  function handleKey(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step && options.length > 0) {
      event.preventDefault()
      setActive(options[(index + step + options.length) % options.length]!.key)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (active !== null) {
        if (!busy) current?.choose()
      } else setEntered(true)
    }
  }

  return (
    <div className="grid gap-4">
      <input
        // The dialog looks for this attribute when it opens. React's autoFocus does not set it.
        ref={(input) => {
          box.current = input
          input?.setAttribute('autofocus', '')
        }}
        type="text"
        role="combobox"
        className="pds-input"
        aria-label="Search, go to a page or add something"
        aria-expanded={options.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={current && optionId(index)}
        placeholder="Search, or type something to add"
        autoComplete="off"
        maxLength={MAX_LENGTH}
        value={text}
        onChange={(event) => {
          setAdded('')
          change(event.target.value)
        }}
        onKeyDown={handleKey}
      />
      <ErrorMessage error={error ?? searchError} />
      <p className={added ? 'pds-hint break-words' : 'sr-only'} role="status">
        {added || (typed && ready ? `${options.length} to choose from` : '')}
      </p>
      <ul id={listId} role="listbox" aria-label="Results" className="deck-options">
        {options.map(({ key, label, hint, detail, choose }, at) => (
          <li
            key={key}
            id={optionId(at)}
            role="option"
            className="deck-option"
            aria-selected={at === index}
            // Keeps the keyboard in the search box.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => !busy && choose()}
          >
            <span className="deck-option-label">{label}</span>
            <span className="pds-hint">{hint}</span>
            {detail && <span className="deck-option-label pds-hint">{detail}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}
