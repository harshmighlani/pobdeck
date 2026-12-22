import { useState } from 'react'
import { ErrorMessage } from '../../app/action.js'
import type { Widget } from '../../app/api.js'
import { useCommand, type ModuleUi } from '../../app/deck.js'
import { LoadRecord } from '../../app/record.js'
import { ImageDialog } from './image-dialog.js'
import {
  addressOf,
  ImagePicker,
  UploadButton,
  useImages,
  type Image,
  type ImageFields,
} from './images.js'

interface ImageSettings {
  image: string
  caption: string
  fit: 'cover' | 'contain'
}

function ImageWidget({ widget }: { widget: Widget<ImageSettings> }) {
  const { image: id, caption, fit } = widget.settings
  const { data, error } = useCommand<{ id: string; data: ImageFields }>('record_read', {
    type: 'image',
    id,
  })
  if (error !== null) return <p className="pds-hint">This picture is no longer on the deck.</p>
  // The last picture's description must not be used for a new one.
  if (data?.id !== id) return null
  return (
    <figure className="deck-image">
      <img src={addressOf(id)} alt={data.data.alt} data-fit={fit} loading="lazy" />
      {caption && <figcaption className="pds-hint break-words">{caption}</figcaption>}
    </figure>
  )
}

function ImagesScreen() {
  const { data, error } = useImages()
  const [opened, setOpened] = useState<Image | null>(null)
  if (!data) return <ErrorMessage error={error} />
  const { images, total } = data
  return (
    <>
      <ErrorMessage error={error} />
      <UploadButton label="Upload a picture" />
      {total === 0 && (
        <p className="pds-card">
          No pictures yet. Upload one here, or ask an agent to add one. Then show it with an image
          widget.
        </p>
      )}
      <ul className="deck-gallery">
        {images.map((image) => (
          <li key={image.id}>
            <button type="button" className="deck-thumbnail" onClick={() => setOpened(image)}>
              <img src={image.address} alt={image.alt} loading="lazy" />
              <span>{image.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {total > images.length && (
        <p className="pds-hint">
          Showing the newest {images.length} of {total}. Search finds the others.
        </p>
      )}
      {opened && <ImageDialog image={opened} onClose={() => setOpened(null)} />}
    </>
  )
}

function ImageResult({ id, onClose }: { id: string; onClose: () => void }) {
  return (
    <LoadRecord<ImageFields> type="image" id={id} onClose={onClose}>
      {(image) => <ImageDialog image={image} onClose={onClose} />}
    </LoadRecord>
  )
}

export default {
  widgets: { image: ImageWidget },
  screen: { name: 'images', title: 'Images', component: ImagesScreen },
  results: { image: { label: 'Picture', dialog: ImageResult } },
  editors: { image: ImagePicker },
} satisfies ModuleUi
