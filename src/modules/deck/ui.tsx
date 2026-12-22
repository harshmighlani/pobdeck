import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand, type Widget } from '../../app/api.js'
import { useDeck, type ModuleUi } from '../../app/deck.js'
import { TONES } from '../../app/icons.js'
import type { LabelColour } from '../../shared/colours.js'
import { Markdown, MarkdownLine } from '../../app/markdown.js'
import { PageIcon, PageIconInput } from '../../app/page-icon.js'
import { Stat } from '../../app/stat.js'
import { AgendaWidget } from './agenda.js'
import { ChartWidget } from './chart.js'
import { EmbedWidget, HtmlWidget } from './frames.js'

function TextWidget({ widget }: { widget: Widget<{ text: string }> }) {
  return <Markdown text={widget.settings.text} />
}

function NumberWidget({
  widget,
}: {
  widget: Widget<{ value: number; unit: string; caption: string }>
}) {
  const { value, unit, caption } = widget.settings
  return (
    <Stat label={caption}>
      {value.toLocaleString(undefined, { maximumFractionDigits: 10 })}
      {unit && <span className="pds-card-title"> {unit}</span>}
    </Stat>
  )
}

interface ListItem {
  text: string
  done: boolean
}

function ListWidget({ widget }: { widget: Widget<{ checklist: boolean; items: ListItem[] }> }) {
  const { checklist, items } = widget.settings
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()

  const tick = (index: number, done: boolean) =>
    run(async () => {
      await runCommand('widget_update', {
        id: widget.id,
        version: widget.version,
        settings: { items: items.with(index, { ...items[index]!, done }) },
      })
      await refresh()
    })

  if (items.length === 0) return <p className="pds-hint">This list is empty.</p>
  return (
    <>
      <ErrorMessage error={error} />
      <ul className={checklist ? 'grid gap-3' : 'deck-rows'}>
        {items.map((item, index) => (
          <li key={index} className="break-words">
            {checklist ? (
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="deck-checkbox"
                  checked={item.done}
                  disabled={busy}
                  onChange={(event) => void tick(index, event.target.checked)}
                />
                <span className={item.done ? 'min-w-0 line-through' : 'min-w-0'}>
                  <MarkdownLine text={item.text} />
                </span>
              </label>
            ) : (
              <MarkdownLine text={item.text} />
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

function LinkWidget({
  widget,
}: {
  widget: Widget<{ label: string; url: string; description: string }>
}) {
  const { label, url, description } = widget.settings
  return (
    <>
      <a className="deck-link break-words" href={url} target="_blank" rel="noopener noreferrer">
        {label}
      </a>
      <p className="pds-hint break-words">{description || new URL(url).host}</p>
    </>
  )
}

function LinkTilesWidget({
  widget,
}: {
  widget: Widget<{ links: { label: string; url: string; icon: string; colour: LabelColour }[] }>
}) {
  const { links } = widget.settings
  if (links.length === 0) return <p className="pds-hint">There are no links yet.</p>
  return (
    <ul className="deck-tiles">
      {links.map(({ label, url, icon, colour }, index) => (
        <li key={index}>
          <a
            className={`deck-tile pds-tone-${TONES[colour]}`}
            href={url}
            {...(!url.startsWith('#') && { target: '_blank', rel: 'noopener noreferrer' })}
          >
            <PageIcon icon={icon} />
            <span>{label}</span>
          </a>
        </li>
      ))}
    </ul>
  )
}

export default {
  editors: { icon: PageIconInput },
  widgets: {
    text: TextWidget,
    number: NumberWidget,
    list: ListWidget,
    link: LinkWidget,
    link_tiles: LinkTilesWidget,
    agenda: AgendaWidget,
    chart: ChartWidget,
    embed: EmbedWidget,
    html: HtmlWidget,
  },
} satisfies ModuleUi
