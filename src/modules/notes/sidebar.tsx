import {
  Archive,
  CalendarDays,
  ChevronRight,
  CloudOff,
  LayoutTemplate,
  SquarePen,
  Star,
  Sun,
  type LucideIcon,
} from 'lucide-react'
import { useState, type DragEvent, type ReactNode } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { useDeck } from '../../app/deck.js'
import { ColourLabel } from '../../app/fields.js'
import { PageIcon } from '../../app/page-icon.js'
import { useRemembered } from '../../app/remembered.js'
import { useIsPhone } from '../../app/window.js'
import { dailyId } from './daily.js'
import { openDay } from './day.js'
import {
  addressOf,
  inTree,
  isView,
  pagesAround,
  viewOf,
  type Page,
  type Tag,
  type TreePage,
} from './notes.js'
import { startNote, useOpenTitle, useUnsaved } from './session.js'
import { useOrganise } from './tags-input.js'

export const openNew = (start: object = {}) => {
  window.location.hash = addressOf(startNote(start))
}

export function PageLink({ page, current = false }: { page: Page; current?: boolean }) {
  // The open note is called what its page says, which the deck may not have yet.
  const title = useOpenTitle(page.id)
  return (
    <a
      href={addressOf(page.id)}
      className="deck-page-link"
      aria-current={current ? 'page' : undefined}
      draggable={false}
    >
      <PageIcon icon={page.icon || 'note'} />
      <span>{title || page.title}</span>
    </a>
  )
}

/** What starts folded can be opened, and stays as it was left. */
function useFolds(name: string) {
  const [folded, setFolded] = useRemembered<string[]>(name, [])
  return {
    isFolded: (id: string) => folded.includes(id),
    toggle: (id: string) =>
      setFolded(folded.includes(id) ? folded.filter((other) => other !== id) : [...folded, id]),
  }
}

/**
 * Beside a page that lists notes already, the tree of notes starts folded, so that they are not all
 * there twice. This is remembered when it has been unfolded there.
 */
const UNFOLDED = 'All notes, beside a list'
/** The same for tags on a phone, where they would push the notes off the screen. */
const UNFOLDED_TAGS = 'Tags, on a phone'

function Fold({ open, label, onClick }: { open: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="deck-fold"
      aria-expanded={open}
      aria-label={label}
      onClick={onClick}
    >
      <ChevronRight aria-hidden="true" />
    </button>
  )
}

/** In reach wherever the page is scrolled to, and with the list hidden. */
export function NewNote({ tags, current }: { tags: Tag[]; current: string }) {
  return (
    <button
      type="button"
      className="pds-button pds-button-primary deck-new-note"
      aria-label="New note"
      title="New note"
      onClick={() => {
        const tag = tags.find(({ id }) => current === `tag:${id}`)
        openNew(tag && { tags: [tag.path] })
      }}
    >
      <SquarePen aria-hidden="true" className="deck-button-icon" />
      <span>New note</span>
    </button>
  )
}

export function Sidebar({ pages, tags, current }: { pages: Page[]; tags: Tag[]; current: string }) {
  const sections = useFolds('notes-sections')
  const phone = useIsPhone()
  const { today, refresh } = useDeck()
  const { error, run } = useAction()
  const unsaved = useUnsaved().filter(({ id }) => id !== current)
  const live = pages.filter(({ archived }) => !archived)
  const favourites = live.filter(({ favourite }) => favourite)
  const isOpen = (name: string) =>
    name === UNFOLDED || name === UNFOLDED_TAGS ? sections.isFolded(name) : !sections.isFolded(name)
  const section = (name: string, link: ReactNode, content: ReactNode, id = name) => (
    <section>
      <div className="deck-notes-section-bar">
        <Fold open={isOpen(id)} label={name} onClick={() => sections.toggle(id)} />
        <h2 className="deck-notes-section">{link}</h2>
      </div>
      {isOpen(id) && content}
    </section>
  )
  const list = (view: 'daily' | 'templates' | 'archive', label: string, Icon: LucideIcon) => (
    <a
      href={viewOf(view)}
      className="deck-page-link"
      aria-current={current === view ? 'page' : undefined}
    >
      <Icon aria-hidden="true" className="deck-button-icon" />
      <span>{label}</span>
    </a>
  )
  return (
    <nav className="deck-notes-sidebar" aria-label="Notes">
      <a
        href={addressOf(dailyId(today))}
        className="deck-page-link"
        aria-current={current === dailyId(today) ? 'page' : undefined}
        onClick={(event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey) return
          event.preventDefault()
          void run(() => openDay(today, pages, refresh))
        }}
      >
        <Sun aria-hidden="true" className="deck-button-icon" />
        <span>Today</span>
      </a>
      <ErrorMessage error={error} />
      {unsaved.length > 0 && (
        <section>
          <h2 className="deck-notes-section">Not saved yet</h2>
          <ul>
            {unsaved.map(({ id, title }) => (
              <li key={id}>
                <a href={addressOf(id)} className="deck-page-link">
                  <CloudOff aria-hidden="true" className="deck-button-icon" />
                  <span>{title}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {favourites.length > 0 &&
        section(
          'Favourites',
          <a href={viewOf('favourites')}>Favourites</a>,
          <ul>
            {favourites.map((page) => (
              <li key={page.id}>
                <PageLink page={page} current={page.id === current} />
              </li>
            ))}
          </ul>,
        )}
      {tags.length > 0 &&
        section(
          'Tags',
          'Tags',
          <TagTree tags={tags} current={current} />,
          phone ? UNFOLDED_TAGS : undefined,
        )}
      {section(
        'All notes',
        <a href="#/notes" aria-current={current === '' ? 'page' : undefined}>
          All notes
        </a>,
        live.length === 0 ? (
          <p className="pds-hint">No notes yet.</p>
        ) : (
          <NoteTree
            // These have lists of their own, and there is a daily note for every day.
            pages={live.filter(
              ({ template, day, parent }) => template === 'none' && !(day && parent === null),
            )}
            current={current}
          />
        ),
        isView(current) ? UNFOLDED : undefined,
      )}
      <div>
        {live.some(({ day }) => day) && list('daily', 'Daily notes', CalendarDays)}
        {live.some(({ template }) => template !== 'none') &&
          list('templates', 'Templates', LayoutTemplate)}
        {live.length < pages.length && list('archive', 'Archive', Archive)}
      </div>
    </nav>
  )
}

function TagTree({ tags, current }: { tags: Tag[]; current: string }) {
  const { isFolded, toggle } = useFolds('notes-tags-folded')
  const hidden = new Set<string>()
  // They come in order of path, so one that holds others is always before them.
  for (const { id, parent } of tags) {
    if (parent !== null && (hidden.has(parent) || isFolded(parent))) hidden.add(id)
  }
  return (
    <ul className="deck-tree">
      {tags
        .filter(({ id }) => !hidden.has(id))
        .map((tag) => (
          <li key={tag.id} data-depth={tag.path.split('/').length - 1}>
            {tags.some(({ parent }) => parent === tag.id) ? (
              <Fold
                open={!isFolded(tag.id)}
                label={`Tags inside ${tag.name}`}
                onClick={() => toggle(tag.id)}
              />
            ) : (
              <span className="deck-fold" />
            )}
            <a
              href={viewOf(`tag:${tag.id}`)}
              className="deck-page-link"
              aria-current={current === `tag:${tag.id}` ? 'page' : undefined}
            >
              <ColourLabel colour={tag.colour}>{tag.name}</ColourLabel>
              <span className="pds-hint">{tag.count}</span>
            </a>
          </li>
        ))}
    </ul>
  )
}

type Place = 'before' | 'inside' | 'after'

function NoteTree({ pages, current }: { pages: Page[]; current: string }) {
  const { isFolded, toggle } = useFolds('notes-folded')
  const { error, organise } = useOrganise()
  const [dragged, setDragged] = useState<string | null>(null)
  const [target, setTarget] = useState<{ id: string; place: Place } | null>(null)
  // The way to the open note is always shown.
  const open = new Set(pagesAround(pages, current).map(({ id }) => id))
  const isShut = (id: string) => isFolded(id) && !open.has(id)
  const tree = inTree(pages)
  const hidden = new Set<string>()
  for (const { id, parent } of tree) {
    if (parent !== null && (hidden.has(parent) || isShut(parent))) hidden.add(id)
  }
  const holders = new Set(pages.map(({ parent }) => parent))

  /** Where a note would go if it were let go here. Not inside itself. */
  function placeAt(event: DragEvent<HTMLElement>, page: TreePage): Place | null {
    if (dragged === null || dragged === page.id) return null
    if (pagesAround(pages, page.id).some(({ id }) => id === dragged)) return null
    const { top, height } = event.currentTarget.getBoundingClientRect()
    const down = (event.clientY - top) / height
    return down < 0.3 ? 'before' : down > 0.7 ? 'after' : 'inside'
  }
  function drop(page: TreePage, place: Place) {
    if (place === 'inside') return organise([dragged!], { parent: page.id })
    const beside = tree.filter(({ parent, id }) => parent === page.parent && id !== dragged)
    const at = beside.findIndex(({ id }) => id === page.id) + (place === 'after' ? 1 : 0)
    return organise([dragged!], { parent: page.parent, before: beside[at]?.id ?? null })
  }

  return (
    <>
      <ErrorMessage error={error} />
      <ul className="deck-tree">
        {tree
          .filter(({ id }) => !hidden.has(id))
          .map((page) => (
            <li
              key={page.id}
              data-depth={Math.min(page.depth, 6)}
              data-drop={target?.id === page.id ? target.place : undefined}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move'
                // Dropped in some text, it is a link to the note.
                event.dataTransfer.setData('text/plain', `[${page.title}](${addressOf(page.id)})`)
                setDragged(page.id)
              }}
              onDragEnd={() => {
                setDragged(null)
                setTarget(null)
              }}
              onDragOver={(event) => {
                const place = placeAt(event, page)
                if (place) event.preventDefault()
                if (target?.id !== page.id || target.place !== place) {
                  setTarget(place && { id: page.id, place })
                }
              }}
              onDrop={(event) => {
                const place = placeAt(event, page)
                if (!place) return
                event.preventDefault()
                void drop(page, place)
              }}
            >
              {holders.has(page.id) ? (
                <Fold
                  open={!isShut(page.id)}
                  label={`Notes inside ${page.title}`}
                  onClick={() => toggle(page.id)}
                />
              ) : (
                <span className="deck-fold" />
              )}
              <PageLink page={page} current={page.id === current} />
              {page.favourite && (
                <Star aria-label="Favourite" role="img" className="deck-button-icon deck-star" />
              )}
            </li>
          ))}
      </ul>
    </>
  )
}
