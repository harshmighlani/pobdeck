import { useSyncExternalStore } from 'react'
import type { Widget } from '../../app/api.js'
import { embedAddress } from '../../shared/embed.js'

export function EmbedWidget({ widget }: { widget: Widget<{ url: string }> }) {
  const { url } = widget.settings
  const address = new URL(embedAddress(url))
  if (address.origin === window.location.origin) {
    return <p className="pds-hint">A deck cannot show itself.</p>
  }
  // YouTube refuses to play without knowing the site it is on. Other sites are not told.
  const needsReferrer = address.hostname === 'www.youtube-nocookie.com'
  return (
    <div className="deck-embed">
      <iframe
        className="deck-frame"
        title={widget.title || address.host}
        src={address.href}
        // Its own origin, which is never the deck's, so the page can use its own storage.
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation"
        allow="fullscreen; encrypted-media; picture-in-picture"
        referrerPolicy={needsReferrer ? 'strict-origin-when-cross-origin' : 'no-referrer'}
        loading="lazy"
      />
      <a className="pds-hint underline" href={url} target="_blank" rel="noopener noreferrer">
        Open {new URL(url).host}
      </a>
    </div>
  )
}

/** Design tokens passed to custom HTML, and the names it knows them by. */
const COLOURS = {
  text: 'foreground',
  'secondary-text': 'muted-foreground',
  surface: 'surface',
  panel: 'panel',
  primary: 'primary',
  'primary-text': 'primary-foreground',
  border: 'border',
}

function readTheme(): string {
  const root = document.documentElement
  const style = getComputedStyle(root)
  const params = new URLSearchParams(
    Object.entries(COLOURS).map(([name, token]) => [
      name,
      style.getPropertyValue(`--pds-${token}`).trim(),
    ]),
  )
  if (root.classList.contains('dark')) params.set('dark', '1')
  return params.toString()
}

function onThemeChange(notify: () => void) {
  const observer = new MutationObserver(notify)
  observer.observe(document.documentElement, { attributeFilter: ['class', 'style', 'data-theme'] })
  return () => observer.disconnect()
}

/** The Worker serves the HTML with a policy that blocks the network. See src/worker/frames.ts. */
export function HtmlWidget({ widget }: { widget: Widget<{ html: string }> }) {
  const theme = useSyncExternalStore(onThemeChange, readTheme)
  return (
    <iframe
      className="deck-frame"
      title={widget.title || 'Custom HTML'}
      src={`/frames/${widget.id}?v=${widget.version}&${theme}`}
      sandbox="allow-scripts"
    />
  )
}
