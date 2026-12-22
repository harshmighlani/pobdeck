import { Settings2 } from 'lucide-react'
import { useDeferredValue, useState } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand } from '../../app/api.js'
import { useCommand, useDeck } from '../../app/deck.js'
import { ColourLabel } from '../../app/fields.js'
import { formatTime } from '../../app/format.js'
import { PageIcon } from '../../app/page-icon.js'
import { useRemembered } from '../../app/remembered.js'
import { withoutMarks } from '../../shared/markdown.js'
import { Files } from './import.js'
import { addressOf, type Note, type Tag } from './notes.js'
import { BackButton } from './note-page.js'
import { ParentPicker } from './parent-picker.js'
import { TagDialog } from './tag-dialog.js'
import { TagBox, useOrganise } from './tags-input.js'

const SORTS = { changed: 'Last changed', created: 'Newest', title: 'Title' }
/** As many as one request can read. Past that, words or a tag find the rest. */
const MOST = 100
const FEW = 30
const TITLES: Record<string, string> = {
  favourites: 'Favourites',
  daily: 'Daily notes',
  templates: 'Templates',
  archive: 'Archive',
}

/** Notes with their first lines: all of them, favourites, the archive, or those with a tag. */
export function NoteList({ view, tags }: { view: string; tags: Tag[] }) {
  const tag = tags.find(({ id }) => view === `tag:${id}`)
  const [query, setQuery] = useState('')
  const searched = useDeferredValue(query.trim())
  const [sort, setSort] = useRemembered<keyof typeof SORTS>('notes-sort', 'changed')
  const [limit, setLimit] = useState(FEW)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [editing, setEditing] = useState(false)
  const { data, error } = useCommand<{ notes: Note[]; found: number; noteCount: number }>(
    'notes_list',
    {
      limit,
      sort,
      ...(searched && { query: searched }),
      ...(tag && { tag: tag.path }),
      ...(view === 'favourites' && { favourites: true }),
      ...(view === 'archive' && { archived: true }),
      ...(view === 'templates' && { templates: true }),
      ...(view === 'daily' && { daily: true }),
    },
  )
  if (view.startsWith('tag:') && !tag) {
    return (
      <div className="deck-notes-start">
        <BackButton />
        <p>This tag is no longer on the deck. It may be in the trash, under History.</p>
      </div>
    )
  }
  const title = tag ? tag.path : (TITLES[view] ?? 'All notes')
  // A note that has gone, or does not fit any more, is not selected either.
  const chosen = selected.filter((id) => data?.notes.some((note) => note.id === id))

  return (
    <div className="deck-notes-start">
      {view && <BackButton />}
      <header className="deck-list-bar">
        <h2 className="pds-dialog-title">
          {tag ? <ColourLabel colour={tag.colour}>{title}</ColourLabel> : title}
        </h2>
        {tag && (
          <button
            type="button"
            className="pds-button pds-button-sm pds-icon-button"
            aria-label="Change this tag"
            title="Change this tag"
            onClick={() => setEditing(true)}
          >
            <Settings2 aria-hidden="true" />
          </button>
        )}
        <input
          type="search"
          className="pds-input"
          aria-label={`Search ${title.toLowerCase()}`}
          placeholder="Search"
          maxLength={200}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {/* Daily notes are always in the order of their days. */}
        <select
          hidden={view === 'daily'}
          className="pds-input"
          aria-label="Sort by"
          value={sort}
          onChange={(event) => setSort(event.target.value as keyof typeof SORTS)}
        >
          {Object.entries(SORTS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="pds-button deck-toggle"
          aria-pressed={selecting}
          onClick={() => {
            setSelecting(!selecting)
            setSelected([])
          }}
        >
          Select
        </button>
      </header>
      <ErrorMessage error={error} />
      {selecting && data && (
        <SelectionBar
          chosen={chosen}
          tags={tags}
          isArchive={view === 'archive'}
          onAll={() => setSelected(data.notes.map(({ id }) => id))}
          onDone={() => setSelected([])}
        />
      )}
      {data?.found === 0 && (
        <p>
          {searched
            ? 'Nothing found.'
            : data.noteCount === 0
              ? 'Nothing here yet. Start a note, or bring some in from another app.'
              : view === 'favourites'
                ? 'No favourites yet. Open a note and choose “Add to favourites” from its menu.'
                : 'No notes here.'}
        </p>
      )}
      <ul className="deck-note-cards">
        {data?.notes.map((note) => (
          <li key={note.id}>
            <NoteCard
              note={note}
              tags={tags}
              {...(selecting && {
                selected: chosen.includes(note.id),
                onSelect: (on: boolean) =>
                  setSelected(on ? [...chosen, note.id] : chosen.filter((id) => id !== note.id)),
              })}
            />
          </li>
        ))}
      </ul>
      {data && data.found > data.notes.length && (
        <div className="flex flex-wrap items-center gap-3">
          {limit < MOST && (
            <button
              type="button"
              className="pds-button pds-button-outline"
              onClick={() => setLimit(MOST)}
            >
              Show more
            </button>
          )}
          <p className="pds-hint">
            {data.notes.length} of {data.found}. {limit === MOST && 'Search to find the rest.'}
          </p>
        </div>
      )}
      {!view && <Files />}
      {editing && tag && <TagDialog tag={tag} onClose={() => setEditing(false)} />}
    </div>
  )
}

function SelectionBar({
  chosen,
  tags,
  isArchive,
  onAll,
  onDone,
}: {
  chosen: string[]
  tags: Tag[]
  isArchive: boolean
  onAll: () => void
  onDone: () => void
}) {
  const { refresh } = useDeck()
  const { busy, error, organise } = useOrganise()
  const deleting = useAction()
  const [moving, setMoving] = useState(false)
  const none = busy || deleting.busy || chosen.length === 0
  const act = async (changes: object) => {
    await organise(chosen, changes)
    setMoving(false)
  }
  const button = (label: string, changes: object) => (
    <button
      type="button"
      className="pds-button pds-button-sm pds-button-outline"
      disabled={none}
      onClick={() => void act(changes)}
    >
      {label}
    </button>
  )
  return (
    <div className="deck-panel deck-selection" role="group" aria-label="Selected notes">
      <span role="status">{chosen.length} selected</span>
      <button type="button" className="pds-button pds-button-sm" onClick={onAll}>
        Select all
      </button>
      <span className="deck-tag">
        <TagBox all={tags} disabled={none} onAdd={(path) => void act({ addTags: [path] })} />
      </span>
      {button('Add to favourites', { favourite: true })}
      {button(isArchive ? 'Take out of archive' : 'Archive', { archived: !isArchive })}
      <button
        type="button"
        className="pds-button pds-button-sm pds-button-outline"
        disabled={none}
        aria-expanded={moving}
        onClick={() => setMoving(!moving)}
      >
        Move
      </button>
      <button
        type="button"
        className="pds-button pds-button-sm"
        disabled={none}
        title="Notes inside these are deleted too"
        onClick={() =>
          void deleting.run(async () => {
            await runCommand('notes_organise', { action: 'delete', notes: chosen })
            onDone()
            await refresh()
          })
        }
      >
        Delete
      </button>
      {moving && (
        <label className="grid w-full gap-2">
          <span className="pds-label">Move them inside</span>
          <ParentPicker
            children={chosen}
            value={null}
            choose
            onChange={(parent) => void act({ parent })}
          />
        </label>
      )}
      <ErrorMessage error={error ?? deleting.error} />
    </div>
  )
}

/** The name and first lines of a note, to open it by. */
function NoteCard({
  note,
  tags,
  selected,
  onSelect,
}: {
  note: Note
  tags: Tag[]
  selected?: boolean
  onSelect?: (on: boolean) => void
}) {
  const words = withoutMarks(note.text).trim()
  const [first = '', ...rest] = words.split('\n')
  const title = note.title || first || 'Untitled'
  const start = (note.title ? words : rest.join('\n').trim()).slice(0, 300)
  // Words found in the title are already in view.
  const found = note.match && withoutMarks(note.match)
  const shown = found && found !== title ? found : start
  const content = (
    <>
      <span className="deck-note-card-title">
        <PageIcon icon={note.icon} />
        <span>{title}</span>
      </span>
      {shown && <span className="deck-note-card-text">{shown}</span>}
      {note.tags.length > 0 && (
        <span className="deck-note-card-tags">
          {note.tags.map((path) => (
            <ColourLabel
              key={path}
              colour={tags.find((tag) => tag.path === path)?.colour ?? 'grey'}
            >
              {path}
            </ColourLabel>
          ))}
        </span>
      )}
      <span className="pds-hint">{formatTime(note.updatedAt)}</span>
    </>
  )
  if (!onSelect) {
    return (
      <a href={addressOf(note.id)} className="pds-card deck-note-card">
        {content}
      </a>
    )
  }
  return (
    <label className="pds-card deck-note-card" data-selected={selected || undefined}>
      <input
        type="checkbox"
        className="deck-checkbox"
        aria-label={title}
        checked={selected}
        onChange={(event) => onSelect(event.target.checked)}
      />
      {content}
    </label>
  )
}
