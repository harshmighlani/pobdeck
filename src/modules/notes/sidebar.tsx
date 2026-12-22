import { ChevronRight, SquarePen } from 'lucide-react'
import { PageIcon } from '../../app/page-icon.js'
import { useRemembered } from '../../app/remembered.js'
import { addressOf, inTree, pagesAround, type Page } from './notes.js'
import { startNote } from './session.js'

export const openNew = (start: object = {}) => {
  window.location.hash = addressOf(startNote(start))
}

export function PageLink({ page, current = false }: { page: Page; current?: boolean }) {
  return (
    <a
      href={addressOf(page.id)}
      className="deck-page-link"
      aria-current={current ? 'page' : undefined}
    >
      <PageIcon icon={page.icon || 'note'} />
      <span>{page.title}</span>
    </a>
  )
}

export function Sidebar({ pages, current }: { pages: Page[]; current: string }) {
  const [folded, setFolded] = useRemembered<string[]>('notes-folded', [])
  // The way to the open note is always shown.
  const open = new Set(pagesAround(pages, current).map(({ id }) => id))
  const isFolded = (id: string) => folded.includes(id) && !open.has(id)
  const tree = inTree(pages)
  const hidden = new Set<string>()
  for (const { id, parent } of tree) {
    if (parent !== null && (hidden.has(parent) || isFolded(parent))) hidden.add(id)
  }
  const holders = new Set(pages.map(({ parent }) => parent))

  return (
    <nav className="deck-notes-sidebar" aria-label="Notes">
      <button
        type="button"
        className="pds-button pds-button-primary justify-self-start"
        onClick={() => openNew()}
      >
        <SquarePen aria-hidden="true" className="deck-button-icon" />
        New note
      </button>
      <section className="grid gap-1">
        <h2 className="deck-notes-section">
          <a href="#/notes">All notes</a>
        </h2>
        {pages.length === 0 && <p className="pds-hint">No notes yet.</p>}
        <ul className="deck-tree">
          {tree
            .filter(({ id }) => !hidden.has(id))
            .map((page) => (
              <li key={page.id} data-depth={Math.min(page.depth, 6)}>
                {holders.has(page.id) ? (
                  <button
                    type="button"
                    className="deck-fold"
                    aria-expanded={!isFolded(page.id)}
                    aria-label={`Notes inside ${page.title}`}
                    onClick={() =>
                      setFolded(
                        folded.includes(page.id)
                          ? folded.filter((id) => id !== page.id)
                          : [...folded, page.id],
                      )
                    }
                  >
                    <ChevronRight aria-hidden="true" />
                  </button>
                ) : (
                  <span className="deck-fold" />
                )}
                <PageLink page={page} current={page.id === current} />
              </li>
            ))}
        </ul>
      </section>
    </nav>
  )
}
