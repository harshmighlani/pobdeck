import { MAX_TEXT } from './limits.js'
import { merge, takeTheirs, type Clash } from '../../shared/merge.js'

/** What is written on a note's own page, and so saved as the owner types. */
export interface Content {
  title: string
  text: string
  icon: string
  cover: string | null
}
export interface Saved extends Content {
  version: number
}
export interface TitleOrTextClash extends Clash {
  part: 'title' | 'text'
}

/** What has been typed and not saved. It is kept in the browser until it is. */
export interface Draft {
  /** The note as last read. Null if it has not been added yet. */
  saved: Saved | null
  mine: Content
  /** What a new note starts with that is not written on it, such as the note it is inside. */
  start: object
  clashes: TitleOrTextClash[]
}

export type Status =
  | 'saved'
  /** Typed a moment ago, or being sent now. */
  | 'saving'
  | 'offline'
  | 'signed-out'
  | 'clash'
  | 'empty'
  | 'too-long'
  /** Deleted by someone else while it was open. */
  | 'gone'
  | 'error'

export interface SessionState {
  status: Status
  error: string | null
  mine: Content
  saved: Saved | null
  start: object
  clashes: TitleOrTextClash[]
  /** Goes up when `mine` changes in some other way than by typing, so the editor must follow. */
  outside: number
}

export type FailureCode =
  'offline' | 'signed_out' | 'conflict' | 'not_found' | 'invalid_input' | 'other'

/** What the session needs from the page, so that it can be tested without one. */
export interface SessionTools {
  run<Result>(name: string, input: object, options?: { leaving?: boolean }): Promise<Result>
  codeOf(error: unknown): FailureCode
  keep(id: string, draft: Draft): void
  forget(id: string): void
  /** Called after each save. `added` is true if the note is new. */
  onSaved(activityId: string, added: boolean): void
}

/** Saves this long after typing stops, and at least this often while it goes on. */
const PAUSE_MS = 1500
const LONGEST_MS = 10_000
const RETRY_MS = 15_000
/** How often one save tries again after someone else has changed the note first. */
const TRIES = 4
/** A text this long is worth keeping when most of it goes. */
const LONG = 200

const EMPTY: Content = { title: '', text: '', icon: '', cover: null }
const contentOf = ({ title, text, icon, cover }: Content): Content => ({ title, text, icon, cover })
// The deck trims both, so a space being typed at the end is not a change worth saving.
const isSame = (a: Content, b: Content) =>
  a.title.trim() === b.title.trim() &&
  a.text.trim() === b.text.trim() &&
  a.icon === b.icon &&
  a.cover === b.cover

/**
 * One note while it is being written. It saves as the owner types, takes in what others change
 * meanwhile, and never drops typed words: they stay in the browser until the deck has them.
 */
export class NoteSession {
  #saved: Saved | null
  #mine: Content
  #start: object
  #clashes: TitleOrTextClash[]
  #outside = 0
  #status: Status = 'saved'
  #error: string | null = null
  #timer: ReturnType<typeof setTimeout> | undefined
  /** When the oldest unsaved change was made. */
  #waitingSince: number | null = null
  #sending: Promise<void> | null = null
  /** Read from the deck while a save was on its way. */
  #arrived: Saved | null = null
  /** The next save starts a new history entry. */
  #apart = false
  /** Asked to save while a save was already on its way. */
  #again = false
  /** Sent without an answer, so the deck may or may not have it. */
  #unsure: Content | null = null
  readonly #listeners = new Set<() => void>()
  /** Passes on what is in the editor but has not been heard of yet. Set while one is open. */
  collect: (() => void) | null = null
  #state: SessionState

  constructor(
    readonly id: string,
    draft: { saved: Saved | null; start?: object } | Draft,
    private readonly tools: SessionTools,
  ) {
    this.#saved = draft.saved
    this.#start = draft.start ?? {}
    this.#mine = 'mine' in draft ? draft.mine : draft.saved ? contentOf(draft.saved) : { ...EMPTY }
    this.#clashes = 'clashes' in draft ? draft.clashes : []
    this.#state = this.#read()
  }

  readonly getState = () => this.#state
  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  get isDirty(): boolean {
    return !isSame(this.#mine, this.#saved ?? EMPTY)
  }
  get isWatched(): boolean {
    return this.#listeners.size > 0
  }

  /** What the owner typed or chose. */
  change(changes: Partial<Content>) {
    this.#mine = { ...this.#mine, ...changes }
    if (!this.isDirty) {
      // Back to how it was. A save that is on its way will look again when it is done.
      if (!this.#sending) this.#settle()
      return this.#announce()
    }
    this.#keep()
    this.#waitingSince ??= Date.now()
    if (this.#status !== 'offline' && this.#status !== 'signed-out') this.#setStatus('saving')
    const left = this.#waitingSince + LONGEST_MS - Date.now()
    this.#schedule(Math.max(0, Math.min(PAUSE_MS, left)))
  }

  /** Adds to what a note that is not on the deck yet starts with. */
  startWith(changes: object) {
    this.#start = { ...this.#start, ...changes }
    if (this.isDirty) this.#keep()
    this.#announce()
  }

  /** Puts the note as it was at another time, as an entry of its own in the history. */
  async bringBack(content: Content) {
    await this.save()
    // A note that has been cleared cannot be saved, and is just when this is wanted.
    if (this.isDirty && this.#status !== 'empty') {
      throw new Error(
        this.#error ??
          'What you have typed is not saved yet, so this was not brought back. Close this to see why.',
      )
    }
    this.#apart = true
    this.#mine = { ...content }
    this.#outside++
    this.#keep()
    await this.save()
  }

  /** The note as the deck has it now. */
  receive(note: Saved) {
    if (this.#sending) {
      if (note.version > (this.#arrived?.version ?? 0)) this.#arrived = note
      return
    }
    this.#takeIn(note, this.#saved)
    if (this.isDirty) this.#schedule(PAUSE_MS)
    else this.#settle()
    this.#announce()
  }

  /** Lets go of what was typed, once it is kept somewhere else. */
  discard() {
    this.#mine = this.#saved ? contentOf(this.#saved) : { ...EMPTY }
    this.#settle()
  }

  /** Someone deleted it. */
  lose() {
    if (this.#sending) return
    if (this.isDirty) this.#setStatus('gone')
  }

  choose(clash: TitleOrTextClash, choice: 'mine' | 'theirs' | 'both') {
    this.#clashes = this.#clashes.filter((other) => other !== clash)
    if (choice !== 'mine') {
      if (clash.part === 'title') this.#mine = { ...this.#mine, title: clash.theirs }
      else {
        const text = takeTheirs(this.#mine.text, this.#saved!.text, clash, choice === 'both')
        this.#mine = { ...this.#mine, text }
      }
      this.#outside++
    }
    if (this.isDirty) this.#keep()
    void this.save()
  }

  /** Saves now. `leaving` means that the page may be about to close. */
  save({ leaving = false } = {}): Promise<void> {
    clearTimeout(this.#timer)
    if (this.#sending) this.#again = true
    // A second save would build on a version that the first is about to replace.
    this.#sending ??= this.#send(leaving).finally(() => {
      this.#sending = null
      if (this.#arrived) {
        const note = this.#arrived
        this.#arrived = null
        this.receive(note)
      }
      if (this.#again) {
        this.#again = false
        void this.save()
      } else if (this.isDirty && this.#status === 'saving') this.#schedule(PAUSE_MS)
    })
    return this.#sending
  }

  async #send(leaving: boolean): Promise<void> {
    for (let tries = 0; tries < TRIES; tries++) {
      if (!this.isDirty) return this.#settle()
      if (this.#clashes.length > 0) return this.#setStatus('clash')
      if (this.#mine.text.trim().length > MAX_TEXT) return this.#setStatus('too-long')
      if (!this.#mine.text.trim() && !this.#mine.title.trim()) return this.#setStatus('empty')

      const sent = this.#mine
      const before = this.#saved
      // Saves made while typing replace one another in the history. One that takes out most of the
      // words does not, so that they can still be found there.
      if (before && before.text.length > LONG && sent.text.length < before.text.length / 2) {
        this.#apart = true
      }
      this.#waitingSince = null
      this.#setStatus('saving')
      try {
        const { note, activityId } = before
          ? await this.tools.run<{ note: Saved; activityId: string }>(
              'notes_update',
              { id: this.id, version: before.version, ...sent, autosave: !this.#apart },
              { leaving },
            )
          : await this.tools.run<{ note: Saved; activityId: string }>(
              'notes_add',
              { ...this.#start, id: this.id, ...sent, autosave: true },
              { leaving },
            )
        this.#apart = false
        this.#unsure = null
        this.#saved = { ...contentOf(note), version: note.version }
        if (this.isDirty) this.#keep()
        else this.#settle()
        this.tools.onSaved(activityId, before === null)
        return
      } catch (error) {
        const code = this.tools.codeOf(error)
        if (code !== 'conflict' && code !== 'not_found') {
          this.#unsure = sent
          return this.#fail(code, error)
        }
        try {
          const { notes } = await this.tools.run<{ notes: Saved[] }>('notes_list', { id: this.id })
          const now = notes[0]!
          // If it holds just what was sent, the save worked and only its answer was lost.
          const worked = isSame(now, sent) || (this.#unsure && isSame(now, this.#unsure))
          const base = worked ? { ...now } : before
          this.#unsure = null
          if (before && now.version === before.version) return this.#fail('other', error)
          this.#takeIn(now, base)
        } catch (failure) {
          const reason = this.tools.codeOf(failure)
          // One that was never added has not been deleted, so the first answer says what is wrong.
          if (reason === 'not_found' && !before) return this.#fail('other', error)
          if (reason === 'not_found') return this.#setStatus('gone')
          return this.#fail(reason, failure)
        }
      }
    }
    this.#schedule(RETRY_MS)
  }

  /** Puts a newer version together with what has been typed since `base`. */
  #takeIn(note: Saved, base: Saved | null) {
    if (this.#saved && note.version <= this.#saved.version) return
    this.collect?.()
    const was = base ?? EMPTY
    const mine = this.#mine
    const pick = <Key extends keyof Content>(key: Key) =>
      mine[key] === was[key] ? note[key] : mine[key]
    // Its ends may differ by the spaces that the deck trims.
    const ownText = mine.text.trim() === was.text.trim() ? was.text : mine.text
    const { text, clashes } = merge(was.text, ownText, note.text)
    const title = mine.title.trim() === was.title.trim() ? note.title : mine.title
    const next = { title, text, icon: pick('icon'), cover: pick('cover') }
    if (
      title === mine.title &&
      base !== null &&
      note.title !== was.title &&
      note.title !== title.trim()
    ) {
      this.#clashes.push({ part: 'title', mine: title, theirs: note.title })
    }
    this.#clashes.push(...clashes.map((clash) => ({ ...clash, part: 'text' as const })))
    this.#saved = { ...contentOf(note), version: note.version }
    if (next.text !== mine.text || next.title !== mine.title) this.#outside++
    this.#mine = next
    if (this.isDirty) this.#keep()
    if (this.#clashes.length > 0) this.#setStatus('clash')
  }

  #fail(code: FailureCode, error: unknown) {
    this.#error = (error as Error).message
    this.#setStatus(
      code === 'offline' ? 'offline' : code === 'signed_out' ? 'signed-out' : 'error',
      this.#error,
    )
    if (code !== 'signed_out') this.#schedule(RETRY_MS)
  }

  /** Nothing is left to save. */
  #settle() {
    clearTimeout(this.#timer)
    this.#waitingSince = null
    this.#clashes = []
    this.tools.forget(this.id)
    this.#setStatus('saved')
  }

  #keep() {
    this.tools.keep(this.id, {
      saved: this.#saved,
      mine: this.#mine,
      start: this.#start,
      clashes: this.#clashes,
    })
  }

  #schedule(after: number) {
    clearTimeout(this.#timer)
    this.#timer = setTimeout(() => void this.save(), after)
  }

  #setStatus(status: Status, error: string | null = null) {
    this.#status = status
    this.#error = error
    this.#announce()
  }

  #announce() {
    this.#state = this.#read()
    for (const listener of this.#listeners) listener()
  }

  #read(): SessionState {
    return {
      status: this.#status,
      error: this.#error,
      mine: this.#mine,
      saved: this.#saved,
      start: this.#start,
      clashes: this.#clashes,
      outside: this.#outside,
    }
  }
}
