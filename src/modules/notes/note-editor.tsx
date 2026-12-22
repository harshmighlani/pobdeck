import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import type { RichTextHandle } from '../../app/editor/rich-text.js'
import { describe } from '../../app/format.js'
import { Markdown } from '../../app/markdown.js'
import { PageIcon } from '../../app/page-icon.js'
import { RichTextInput } from '../../app/rich-text-input.js'
import type { Actor } from '../../app/api.js'
import { ClashBox } from './clash.js'
import { MAX_TEXT, MAX_TITLE } from './limits.js'
import type { NoteSession, SessionState } from './saving.js'
import { startNote, useSessionState } from './session.js'
import { addressOf } from './notes.js'

/** The title and text of a note, saved as they are typed. */
export function NoteEditor({
  session,
  by,
  autoFocus = false,
  compact = false,
  handle,
  children,
}: {
  session: NoteSession
  /** Who last changed the note, to name in a clash. */
  by?: Actor | undefined
  autoFocus?: boolean
  /** In a small space, such as a widget. */
  compact?: boolean
  handle?: RefObject<RichTextHandle | null>
  /** Shown between the title and the text. */
  children?: ReactNode
}) {
  const state = useSessionState(session)
  const own = useRef<RichTextHandle>(null)
  const text = handle ?? own
  const { mine, outside } = state
  useEffect(() => {
    const collect = () => text.current?.read()
    session.collect = collect
    return () => {
      if (session.collect === collect) session.collect = null
    }
  }, [session, text])

  return (
    <div className="deck-note-editor" data-compact={compact || undefined}>
      {!compact && mine.cover && (
        <img className="deck-cover" src={`/files/images/${mine.cover}`} alt="" />
      )}
      <div className="deck-note-heading">
        <PageIcon icon={mine.icon} />
        <TitleInput
          value={mine.title}
          autoFocus={autoFocus && !compact}
          onChange={(title) => session.change({ title })}
          onEnter={() => text.current?.focus()}
        />
      </div>
      {children}
      {state.clashes.map((clash, index) => (
        <ClashBox
          key={index}
          clash={clash}
          who={by ? describe(by) : 'Someone'}
          onChoose={(choice) => session.choose(clash, choice)}
        />
      ))}
      <RichTextInput
        label="Note"
        value={mine.text}
        outside={outside}
        onChange={(text, from) => {
          if (from !== session.getState().outside) return false
          session.change({ text })
        }}
        maxLength={MAX_TEXT}
        autoFocus={autoFocus && compact}
        seamless={!compact}
        handle={text}
        from={() =>
          `From [${mine.title.replace(/[\\[\]]/g, '\\$&') || 'a note'}](${addressOf(session.id)}).`
        }
        // The words are there to read before the editor is.
        whileLoading={mine.text ? <Markdown text={mine.text} /> : null}
      />
    </div>
  )
}

/** One line that wraps when it is long. Enter goes on to the text. */
function TitleInput({
  value,
  autoFocus,
  onChange,
  onEnter,
}: {
  value: string
  autoFocus: boolean
  onChange: (value: string) => void
  onEnter: () => void
}) {
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const element = box.current!
    const fit = () => {
      element.style.height = 'auto'
      element.style.height = `${element.scrollHeight}px`
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element.parentElement!)
    return () => observer.disconnect()
  }, [value])
  return (
    <textarea
      ref={box}
      className="deck-note-title-input"
      aria-label="Title"
      placeholder="Untitled"
      rows={1}
      maxLength={MAX_TITLE}
      autoFocus={autoFocus}
      value={value}
      onChange={(event) => onChange(event.target.value.replace(/\s*\n\s*/g, ' '))}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return
        if (event.key !== 'Enter' && event.key !== 'ArrowDown') return
        event.preventDefault()
        onEnter()
      }}
    />
  )
}

const MESSAGES: Record<SessionState['status'], string> = {
  saved: 'Saved',
  saving: 'Saving…',
  offline: 'Offline. Kept on this device.',
  'signed-out': 'Signed out. Kept on this device.',
  clash: 'Not saved. Choose which to keep.',
  empty: 'Not saved while it is empty.',
  'too-long': 'Too long to save.',
  gone: 'This note was deleted. Your words are kept on this device.',
  error: 'Not saved yet. Trying again soon.',
}

export function SaveStatus({ session }: { session: NoteSession }) {
  const { status, error, saved, mine } = useSessionState(session)
  const isTrouble = status !== 'saved' && status !== 'saving'
  return (
    <div className="deck-save-status">
      <span className="pds-hint" data-trouble={isTrouble || undefined} title={error ?? undefined}>
        {saved || session.isDirty ? MESSAGES[status] : 'New note'}
      </span>
      {/* Only trouble is read out. Hearing “Saved” after every pause would be unbearable. */}
      <span className="sr-only" role="status">
        {isTrouble && MESSAGES[status]}
      </span>
      {status === 'signed-out' && (
        <button
          type="button"
          className="pds-button pds-button-sm pds-button-primary"
          onClick={() => window.location.reload()}
        >
          Sign in
        </button>
      )}
      {(status === 'error' || status === 'offline') && (
        <button
          type="button"
          className="pds-button pds-button-sm"
          onClick={() => void session.save()}
        >
          Try now
        </button>
      )}
      {status === 'gone' && (
        <button
          type="button"
          className="pds-button pds-button-sm pds-button-outline"
          onClick={() => {
            const id = startNote({}, undefined, mine)
            session.discard()
            window.location.hash = addressOf(id)
          }}
        >
          Save as a new note
        </button>
      )}
    </div>
  )
}
