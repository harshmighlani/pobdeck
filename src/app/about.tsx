import { version } from '../../package.json'

const RELEASES = 'https://github.com/paulobrien/pobdeck/releases'

/** The release this page was built from, to quote in a report or to compare with the newest. */
export function About() {
  return (
    <p className="pds-hint">
      POBdeck version {version}.{' '}
      <a className="deck-link" href={RELEASES} target="_blank" rel="noopener noreferrer">
        See all releases
      </a>
    </p>
  )
}
