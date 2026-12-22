export interface ZipEntry {
  /** Its path, with `/` between folders. */
  name: string
  read(): Promise<Uint8Array<ArrayBuffer>>
}

/** A small file can hold a huge one, so each stops at this many bytes. */
const MAX_FILE = 100 * 1024 * 1024
const NOT_ZIP = 'This is not a ZIP that can be read.'

/** Lists the files in a ZIP. Each is only unpacked when it is read. */
export function unzip(bytes: Uint8Array<ArrayBuffer>): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // The index is at the end, before a comment of up to 64 KB.
  let end = bytes.length - 22
  const first = Math.max(0, end - 0xffff)
  while (end >= first && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < first) throw new Error(NOT_ZIP)
  const count = view.getUint16(end + 10, true)
  let at = view.getUint32(end + 16, true)
  if (count === 0xffff || at === 0xffffffff) throw new Error('This ZIP is too large to read.')

  const entries: ZipEntry[] = []
  for (let index = 0; index < count; index++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw new Error(NOT_ZIP)
    const flags = view.getUint16(at + 8, true)
    const method = view.getUint16(at + 10, true)
    const packed = view.getUint32(at + 20, true)
    const nameLength = view.getUint16(at + 28, true)
    const start = view.getUint32(at + 42, true)
    const name = new TextDecoder()
      .decode(bytes.subarray(at + 46, at + 46 + nameLength))
      .replaceAll('\\', '/')
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
    if (name.endsWith('/')) continue
    entries.push({
      name,
      async read() {
        if (flags & 1) throw new Error(`${name} has a password, so it cannot be read.`)
        if (start + 30 > bytes.length) throw new Error(NOT_ZIP)
        const from =
          start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true)
        const content = bytes.slice(from, from + packed)
        if (method === 0) return content
        if (method === 8) return inflate(content, name)
        throw new Error(`${name} is packed in a way that cannot be read.`)
      },
    })
  }
  return entries
}

async function inflate(content: Uint8Array<ArrayBuffer>, name: string) {
  const stream = new Blob([content]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  const reader = stream.getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > MAX_FILE) {
      await reader.cancel()
      throw new Error(`${name} is too large.`)
    }
    parts.push(value)
  }
  const whole = new Uint8Array(size)
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole
}
