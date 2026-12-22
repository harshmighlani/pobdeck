import { Markdown } from '../../app/markdown.js'
import type { TitleOrTextClash } from './saving.js'

/** Shows two versions of one part of a note, and asks which to keep. Neither has been lost. */
export function ClashBox({
  clash,
  who,
  onChoose,
}: {
  clash: TitleOrTextClash
  /** Who made the other change. */
  who: string
  onChoose: (choice: 'mine' | 'theirs' | 'both') => void
}) {
  const side = (label: string, text: string) => (
    <div className="grid content-start gap-2">
      <h4 className="pds-label">{label}</h4>
      <div className="deck-panel">
        {text ? <Markdown text={text} /> : <p className="pds-hint">Deleted</p>}
      </div>
    </div>
  )
  return (
    <section className="deck-clash" aria-label="Choose which to keep">
      <p>
        {who} changed the same {clash.part === 'title' ? 'title' : 'part'} while you were writing.
        Nothing is saved until you choose.
      </p>
      <div className="deck-clash-sides">
        {side('Yours', clash.mine)}
        {side('Theirs', clash.theirs)}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="pds-button pds-button-sm pds-button-outline"
          onClick={() => onChoose('mine')}
        >
          Keep mine
        </button>
        <button
          type="button"
          className="pds-button pds-button-sm pds-button-outline"
          onClick={() => onChoose('theirs')}
        >
          Use theirs
        </button>
        {clash.part === 'text' && clash.mine && clash.theirs && (
          <button
            type="button"
            className="pds-button pds-button-sm pds-button-outline"
            onClick={() => onChoose('both')}
          >
            Keep both
          </button>
        )}
      </div>
    </section>
  )
}
