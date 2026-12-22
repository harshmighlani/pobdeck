import { useId, useRef, useState, type ChangeEvent } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand, type Actor } from '../../app/api.js'
import { useCommand, useDeck } from '../../app/deck.js'
import { prepareImage } from './prepare.js'

export interface ImageFields {
  name: string
  alt: string
  type: string
  bytes: number
}
export interface Image extends ImageFields {
  id: string
  version: number
  address: string
  updatedAt: string
  updatedBy: Actor
}

const SHOWN = 200
export const useImages = (limit = SHOWN) =>
  useCommand<{ total: number; images: Image[] }>('images_list', { limit })

export const addressOf = (id: string) => `/files/images/${id}`

const MAX_NAME = 100

/** Adds a picture from this device, and gives its id. */
export async function addImage(file: File): Promise<string> {
  const name =
    file.name
      .replace(/\.[^.]*$/, '')
      .slice(0, MAX_NAME)
      .trim() || 'Picture'
  const data = await prepareImage(file)
  const input = { action: 'add', name, data }
  const { image } = await runCommand<{ image: Image }>('image_edit', input)
  return image.id
}

/** Adds a picture from this device, then passes its id on. */
export function UploadButton({
  label,
  primary = false,
  onAdded,
}: {
  label: string
  primary?: boolean
  onAdded?: (id: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const [done, setDone] = useState(false)

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // So that choosing the same file again counts as a change.
    event.target.value = ''
    if (!file) return
    setDone(false)
    void run(async () => {
      const id = await addImage(file)
      await refresh()
      setDone(true)
      onAdded?.(id)
    })
  }

  return (
    <div className="grid gap-2">
      <input ref={input} type="file" accept="image/*" hidden onChange={choose} />
      <button
        type="button"
        className={`pds-button ${primary ? 'pds-button-primary' : 'pds-button-outline'} justify-self-start`}
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        {busy ? 'Uploading…' : label}
      </button>
      <span className="sr-only" role="status">
        {done && 'Uploaded.'}
      </span>
      <ErrorMessage error={error} />
    </div>
  )
}

/** Chooses a picture for a widget, or uploads a new one. */
export function ImagePicker({
  id,
  value,
  onChange,
  required,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  required: boolean
}) {
  const { data, error } = useImages()
  const images = data?.images ?? []
  const hintId = useId()
  const chosen = images.find((image) => image.id === value)
  return (
    <div className="grid gap-3">
      <ErrorMessage error={error} />
      <select
        id={id}
        className="pds-input"
        required={required}
        aria-describedby={hintId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {required ? (
          value === '' && <option value="">Choose…</option>
        ) : (
          <option value="">None</option>
        )}
        {value !== '' && !chosen && (
          <option value={value}>{data ? 'Not listed' : 'Loading…'}</option>
        )}
        {images.map((image) => (
          <option key={image.id} value={image.id}>
            {image.name}
          </option>
        ))}
      </select>
      {chosen && <img className="deck-image-preview" src={chosen.address} alt={chosen.alt} />}
      <UploadButton label="Upload a picture" onAdded={onChange} />
      <p id={hintId} className="pds-hint">
        On the Images page, you can describe a picture for people who cannot see it.
      </p>
    </div>
  )
}
