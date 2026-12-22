import { useEffect, useState } from 'react'
import { findNewVersion } from './version.js'

const CHECK_MS = 5 * 60_000
/** Going back and forth between apps should not mean a check each time. */
const MIN_GAP_MS = 60_000

/** Offers to reload the page once a newer version has been deployed. */
export function NewVersion() {
  const [found, setFound] = useState<string | null>(null)
  const [putOff, setPutOff] = useState<string | null>(null)

  useEffect(() => {
    let last = Date.now()
    const check = async () => {
      last = Date.now()
      const version = await findNewVersion()
      if (version) setFound(version)
    }
    const checkIfShown = () => {
      if (!document.hidden && Date.now() - last >= MIN_GAP_MS) void check()
    }
    const checkNow = () => void check()
    const timer = setInterval(checkIfShown, CHECK_MS)
    document.addEventListener('visibilitychange', checkIfShown)
    // A part of the old version that was not loaded yet may have gone from the server.
    window.addEventListener('vite:preloadError', checkNow)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', checkIfShown)
      window.removeEventListener('vite:preloadError', checkNow)
    }
  }, [])

  return (
    // Always on the page, so that screen readers notice when it is filled.
    <div role="status" className="deck-new-version">
      {found && found !== putOff && (
        <div className="pds-card">
          <p>
            <strong>A new version of POBdeck is ready.</strong> Save what you are doing, then
            refresh.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="pds-button pds-button-primary"
              onClick={() => window.location.reload()}
            >
              Refresh
            </button>
            <button type="button" className="pds-button" onClick={() => setPutOff(found)}>
              Later
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
