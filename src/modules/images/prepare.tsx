// The largest that image_edit takes as data.
const MAX_BYTES = 2 * 1024 * 1024
/** The longest side to try, in pixels, until the picture is small enough. */
const SIDES = [2000, 1400, 1000, 600]
const QUALITY = 0.85

/**
 * Makes a picture small enough to send, as base64. Drawing it again also removes what a camera
 * hides in it, such as where it was taken. GIFs are sent as they are, because drawing one would
 * stop it moving.
 */
export async function prepareImage(file: File): Promise<string> {
  if (file.type === 'image/gif') {
    if (file.size > MAX_BYTES) throw new Error('GIFs can be up to 2 MB.')
    return toBase64(file)
  }
  let picture: ImageBitmap
  try {
    picture = await createImageBitmap(file)
  } catch {
    throw new Error('Your browser cannot read this picture. Try a JPEG, PNG or WebP.')
  }
  try {
    for (const side of SIDES) {
      const drawn = await draw(picture, side, file.type)
      if (drawn.size <= MAX_BYTES) return await toBase64(drawn)
    }
  } finally {
    picture.close()
  }
  throw new Error('This picture is too large.')
}

async function draw(picture: ImageBitmap, side: number, original: string): Promise<Blob> {
  const scale = Math.min(1, side / Math.max(picture.width, picture.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(picture.width * scale))
  canvas.height = Math.max(1, Math.round(picture.height * scale))
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height)
  const save = (type: string) =>
    new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('This picture could not be read.'))),
        type,
        QUALITY,
      ),
    )
  const webp = await save('image/webp')
  // Safari gives a PNG instead, which is large for a photo. Only some formats can be see-through.
  const seeThrough = ['image/png', 'image/webp', 'image/avif'].includes(original)
  return webp.type === 'image/webp' || seeThrough ? webp : save('image/jpeg')
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^[^,]*,/, ''))
    reader.onerror = () => reject(new Error('This picture could not be read.'))
    reader.readAsDataURL(blob)
  })
}
