import { useState, type FormEvent } from 'react'
import { ErrorMessage, useAction } from './action.js'
import { runCommand, type Settings } from './api.js'
import { Connect } from './connect.js'
import { useDeck } from './deck.js'
import { Dialog } from './dialog.js'
import { ExportData } from './export-data.js'

const LATEST_START = 12
const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone

export function SettingsDialog({
  settings: opened,
  onClose,
}: {
  settings: Settings
  onClose: () => void
}) {
  // The version being edited stays fixed, so a change made meanwhile is noticed when saving.
  const [settings] = useState(opened)
  const [timeZone, setTimeZone] = useState(settings.timeZone)
  const [dayStart, setDayStart] = useState(settings.dayStart)
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const zones = [...new Set([settings.timeZone, deviceZone, ...Intl.supportedValuesOf('timeZone')])]

  function submit(event: FormEvent, close: () => void) {
    event.preventDefault()
    void run(async () => {
      await runCommand('settings_update', { version: settings.version, timeZone, dayStart })
      await refresh()
      close()
    })
  }

  return (
    <Dialog title="Settings" onClose={onClose}>
      {(close) => (
        <>
          <form onSubmit={(event) => submit(event, close)} className="grid gap-4">
            <div className="grid gap-2">
              <label htmlFor="settings-zone" className="pds-label">
                Time zone
              </label>
              <select
                id="settings-zone"
                className="pds-input"
                value={timeZone}
                onChange={(event) => setTimeZone(event.target.value)}
              >
                {zones.sort().map((zone) => (
                  <option key={zone} value={zone}>
                    {zone.replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-2">
              <label htmlFor="settings-day" className="pds-label">
                A new day starts at
              </label>
              <select
                id="settings-day"
                className="pds-input"
                value={dayStart}
                aria-describedby="settings-day-hint"
                onChange={(event) => setDayStart(Number(event.target.value))}
              >
                {Array.from({ length: LATEST_START + 1 }, (_, hour) => (
                  <option key={hour} value={hour}>
                    {hour === 0 ? 'Midnight' : `${String(hour).padStart(2, '0')}:00`}
                  </option>
                ))}
              </select>
              <p id="settings-day-hint" className="pds-hint">
                Until then, anything you finish counts for the day before.
              </p>
            </div>
            <ErrorMessage error={error} />
            <button
              type="submit"
              className="pds-button pds-button-primary justify-self-start"
              disabled={busy}
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
          </form>
          <Connect />
          <ExportData />
        </>
      )}
    </Dialog>
  )
}
