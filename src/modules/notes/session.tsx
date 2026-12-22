import { useEffect, useState, useSyncExternalStore } from 'react'
import { CommandFailure, runCommand } from '../../app/api.js'
import { askToRefresh, savedQuietly } from '../../app/changes.js'
import {
  NoteSession,
  type Content,
  type Draft,
  type FailureCode,
  type SessionTools,
} from './saving.js'
import type { Note } from './notes.js'
import { withoutMarks } from '../../shared/markdown.js'

/** Notes that are open or have words still to be saved. */
const sessions = new Map<string, NoteSession>()
const listeners = new Set<() => void>()
const tellListeners = () => listeners.forEach((listener) => listener())

// Drafts are kept by tab, because the same note can be open in two. A tab holds a lock for as long
// as it lives, so that another can tell when what it left behind is free to pick up.
const PREFIX = 'pobdeck:draft:'
const tab = crypto.randomUUID()
const lockOf = (name: string) => `pobdeck-tab-${name}`
void navigator.locks?.request(lockOf(tab), () => new Promise(() => {}))
const keyOf = (id: string) => `${PREFIX}${tab}:${id}`

/** Ids of notes whose words could not be kept in the browser, so closing the page would lose them. */
const atRisk = new Set<string>()

const CODES: Record<string, FailureCode> = {
  offline: 'offline',
  signed_out: 'signed_out',
  conflict: 'conflict',
  not_found: 'not_found',
  invalid_input: 'invalid_input',
}
const tools: SessionTools = {
  run: runCommand,
  codeOf: (error) => (error instanceof CommandFailure ? (CODES[error.code] ?? 'other') : 'other'),
  keep(id, draft) {
    try {
      localStorage.setItem(keyOf(id), JSON.stringify(draft))
      atRisk.delete(id)
    } catch (error) {
      console.error('Unsaved words could not be kept in the browser', error)
      atRisk.add(id)
    }
    tellListeners()
  },
  forget(id) {
    localStorage.removeItem(keyOf(id))
    atRisk.delete(id)
    // A note saved after its page was left has nothing more to do here.
    queueMicrotask(() => {
      const session = sessions.get(id)
      if (session) release(session)
    })
  },
  onSaved(activityId, added) {
    if (added) askToRefresh()
    else savedQuietly(activityId)
  },
}

/** Picks up what closed tabs left unsaved, and saves it. */
async function adopt() {
  if (!navigator.locks) return
  await navigator.locks.request('pobdeck-adopt', async () => {
    const { held = [] } = await navigator.locks.query()
    const alive = new Set(held.map(({ name }) => name))
    for (const key of Object.keys(localStorage).filter((name) => name.startsWith(PREFIX))) {
      const [owner = '', id = ''] = key.slice(PREFIX.length).split(':')
      // One note cannot take two sets of changes at once, so the second waits for the next look.
      if (owner === tab || alive.has(lockOf(owner)) || sessions.has(id)) continue
      const kept = localStorage.getItem(key)
      if (kept === null) continue
      try {
        const session = new NoteSession(id, JSON.parse(kept) as Draft, tools)
        sessions.set(id, session)
        localStorage.setItem(keyOf(id), kept)
        localStorage.removeItem(key)
        void session.save().then(() => release(session))
      } catch (error) {
        console.error('Kept words could not be read', error)
      }
    }
  })
  tellListeners()
}
void adopt()

const saveAll = (options?: { leaving: boolean }) => {
  for (const session of sessions.values()) if (session.isDirty) void session.save(options)
}
window.addEventListener('online', () => saveAll())
// The last moment that every browser promises, on a phone too.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) saveAll({ leaving: true })
})
window.addEventListener('beforeunload', (event) => {
  if (atRisk.size > 0) event.preventDefault()
})

function release(session: NoteSession) {
  if (!session.isDirty && !session.isWatched && sessions.get(session.id) === session) {
    sessions.delete(session.id)
  }
  tellListeners()
}

/** Starts a note that the deck does not have yet. It is added once something is written. */
export function startNote(
  start: object = {},
  id: string = crypto.randomUUID(),
  content?: Partial<Content>,
): string {
  const session = new NoteSession(id, { saved: null, start }, tools)
  sessions.set(id, session)
  if (content) session.change(content)
  return id
}

/**
 * Adds a note that was written somewhere else on the page. The words are kept in the browser until
 * the deck has them, so this never fails. It gives what to tell the owner if they are not there yet.
 */
export async function captureNote(text: string): Promise<string> {
  const id = startNote({}, undefined, { text })
  const session = sessions.get(id)!
  await session.save()
  if (!session.isDirty) return ''
  tellListeners()
  return 'Not saved yet. It is kept on this device, and listed under Notes.'
}

/** Notes with words that the deck does not have, unless they are just being saved. */
export function useUnsaved(): { id: string; title: string }[] {
  const list = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () =>
      JSON.stringify(
        [...sessions.values()]
          .filter((session) => session.isDirty && session.getState().status !== 'saving')
          .map(({ id, getState }) => {
            const { title, text } = getState().mine
            return {
              id,
              title: title || withoutMarks(text.slice(0, 300)).trim().split('\n')[0] || 'Untitled',
            }
          }),
      ),
  )
  return JSON.parse(list) as { id: string; title: string }[]
}
export const isStarted = (id: string) => sessions.has(id)

/** The session for a note, once the note has been read or if it is a new one. */
export function useSession(id: string, note: Note | undefined): NoteSession | null {
  const [session, setSession] = useState<NoteSession | null>(() => sessions.get(id) ?? null)

  useEffect(() => {
    if (session) {
      if (note) session.receive(note)
      return
    }
    if (!note) return
    let current = true
    void adopt().then(() => {
      if (!current) return
      const found = sessions.get(id) ?? new NoteSession(id, { saved: note }, tools)
      sessions.set(id, found)
      found.receive(note)
      setSession(found)
    })
    return () => {
      current = false
    }
  }, [id, note, session])

  useEffect(() => {
    if (!session) return
    sessions.set(id, session)
    const stop = session.subscribe(() => {})
    return () => {
      stop()
      void session.save().then(() => release(session))
    }
  }, [id, session])
  return session
}

export const useSessionState = (session: NoteSession) =>
  useSyncExternalStore(session.subscribe, session.getState)

/** The title of a note as it is being typed, or null if it is not open. */
export const useOpenTitle = (id: string) =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => sessions.get(id)?.getState().mine.title ?? null,
  )
