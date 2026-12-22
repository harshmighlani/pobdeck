import { describe, expect, it } from 'vitest'
import { fillIn, longDate } from '../src/modules/notes/daily.js'
import { VaultReader, writeVault, type ExportedNote } from '../src/modules/notes/vault.js'
import { readShared, SHARE_PATH, shareAddress } from '../src/shared/share.js'
import { unzip } from '../src/shared/unzip.js'
import { zip } from '../src/shared/zip.js'
import { command, countSaved, ok, refused, send, signToken } from './helpers.js'

const PACKED =
  'UEsDBBQAAAAIAHitll0AAAAAAgAAAAAAAAACAAAAYS8DAFBLAwQUAAAACAB4rZZdkWtM1wkAAADIAAAABgAAAGEvYi5tZCtJTVQoGQYYAFBLAQIUABQAAAAIAHitll0AAAAAAgAAAAAAAAACAAAAAAAAAAAAEAD9QQAAAABhL1BLAQIUABQAAAAIAHitll2Ra0zXCQAAAMgAAAAGAAAAAAAAAAAAAACAASIAAABhL2IubWRQSwUGAAAAAAIAAgBkAAAATwAAAAAA'
const encode = (text: string) => new TextEncoder().encode(text)
const files = (contents: Record<string, string>) =>
  Object.entries(contents).map(([path, text]) => ({ path, text }))
function read(contents: Record<string, string>, pictures: string[] = []) {
  const vault = new VaultReader(files(contents), pictures, 'My vault')
  const result = vault.read((path) => `/files/images/id-${pictures.indexOf(path)}`)
  const byTitle = new Map(result.notes.map((note) => [note.title, note]))
  const titleOf = (id: string | null) => result.notes.find((note) => note.id === id)?.title ?? null
  return { ...result, note: (title: string) => byTitle.get(title)!, titleOf }
}

describe('importing a folder of Markdown', () => {
  it('turns folders into notes around the ones in them', () => {
    const { notes, note, titleOf } = read({
      'Inbox.md': 'Hello',
      'Work/Clients/Acme.md': '# Acme Ltd\n\nCall them',
      'Work/Work.md': 'About work',
    })
    expect(notes.map(({ title, parent }) => [title, titleOf(parent)])).toEqual([
      ['My vault', null],
      ['Inbox', 'My vault'],
      ['Work', 'My vault'],
      ['Clients', 'Work'],
      ['Acme Ltd', 'Clients'],
    ])
    expect(note('Work').text).toBe('About work')
    expect(note('Acme Ltd').text).toBe('Call them')
  })

  it('reads a Notion export, whose names end in ids', () => {
    const id = (letter: string) => letter.repeat(32)
    const { note, titleOf } = read(
      {
        [`Trips ${id('a')}.md`]: `# Trips\n\n[Rome](Trips%20${id('a')}/Rome%20(May)%20${id('b')}.md)`,
        [`Trips ${id('a')}/Rome (May) ${id('b')}.md`]: '# Rome (May)\n\n![Dome](Rome/dome%201.png)',
      },
      [`Trips ${id('a')}/Rome/dome 1.png`],
    )
    expect(note('Trips').text).toBe(`[Rome](#/notes/${note('Rome (May)').id})`)
    expect(titleOf(note('Rome (May)').parent)).toBe('Trips')
    expect(note('Rome (May)').text).toBe('![Dome](/files/images/id-0)')
  })

  it('reads the links, pictures and tags of Obsidian', () => {
    const { note, pictures } = read(
      {
        'A.md':
          '---\ntags: [work, "home/garden"]\naliases:\n  - First\n---\nSee [[B]], [[Sub/B#Part|the plan]], [[Missing]] and #idea.\n\n![[cat.png|300]] ![[cat.png|A cat]]\n\n`[[B]] #not` and #123\n\n```\n[[B]]\n```',
        'Sub/B.md':
          'Back to [A](../A.md), [out](https://example.com/A.md) and ![x](https://e.com/x.png)',
      },
      ['Files/cat.png', 'Files/unused.png'],
    )
    const b = `#/notes/${note('B').id}`
    expect(note('A').text).toBe(
      `See [B](${b}), [the plan](${b}), [[Missing]] and #idea.\n\n![](/files/images/id-0) ![A cat](/files/images/id-0)\n\n\`[[B]] #not\` and #123\n\n\`\`\`\n[[B]]\n\`\`\`\n\n\`\`\`yaml\naliases:\n  - First\n\`\`\``,
    )
    expect(note('A').tags).toEqual(['work', 'home/garden', 'idea'])
    expect(note('B').text).toBe(
      `Back to [A](#/notes/${note('A').id}), [out](https://example.com/A.md) and ![x](https://e.com/x.png)`,
    )
    expect(pictures).toEqual(['Files/cat.png'])
  })

  it('keeps within what the deck allows', () => {
    const deep = Array.from({ length: 14 }, (_, index) => `f${index}`).join('/')
    const { notes, tooLong } = read({ [`${deep}/Deep.md`]: 'x', 'Long.md': 'y'.repeat(100_001) })
    const byId = new Map(notes.map((note) => [note.id, note]))
    const depth = (id: string | null): number => (id ? 1 + depth(byId.get(id)!.parent) : 0)
    expect(Math.max(...notes.map(({ id }) => depth(id)))).toBe(10)
    expect(tooLong).toEqual(['Long.md'])
  })

  it('can be exported, and imported again as it was', async () => {
    const first = read(
      {
        'Trips/Rome.md':
          '---\ntags:\n  - travel/italy\n---\nWith ![](dome.png), see [[Packing (1)]].',
        'Trips/Packing (1).md': 'For [[Rome]]',
      },
      ['Trips/dome.png'],
    )
    const pictures = new Map([['id-0', 'pictures/dome.png']])
    const written = writeVault(first.notes as ExportedNote[], pictures)
    expect(written.map(({ path }) => path)).toEqual([
      'My vault.md',
      'My vault/Trips.md',
      'My vault/Trips/Rome.md',
      'My vault/Trips/Packing (1).md',
    ])
    expect(written[2]!.text).toContain(
      '![](../../pictures/dome.png), see [Packing (1)](../../My%20vault/Trips/Packing%20%281%29.md)',
    )
    const again = read(Object.fromEntries(written.map(({ path, text }) => [path, text])), [
      'pictures/dome.png',
    ])
    expect(again.note('Rome').tags).toEqual(['travel/italy'])
    expect(again.note('Rome').text).toBe(
      `With ![](/files/images/id-0), see [Packing (1)](#/notes/${again.note('Packing (1)').id}).`,
    )
    expect(again.titleOf(again.note('Rome').parent)).toBe('Trips')
  })

  it('keeps a long first heading, and follows links to names with marks in them', () => {
    const heading = 'word '.repeat(60).trim()
    const { notes, note } = read({
      'Long.md': `# ${heading}\n\nBody`,
      'C# 🎉.md': 'Sharp',
      'Links.md': 'See [it](C%23%20🎉.md)',
    })
    expect(notes.some(({ title, text }) => `${title} ${text}`.includes(heading))).toBe(true)
    expect(note('Links').text).toBe(`See [it](#/notes/${note('C# 🎉').id})`)
  })

  it('writes every note even if some are inside each other', () => {
    const note = { text: '', tags: [] }
    const written = writeVault(
      [
        { ...note, id: 'a', title: 'A', parent: 'b' },
        { ...note, id: 'b', title: 'B', parent: 'a' },
      ],
      new Map(),
    )
    expect(written).toHaveLength(2)
  })

  it('gives two notes with one name two files', () => {
    const note = { text: '', parent: null, tags: [] }
    const written = writeVault(
      [
        { ...note, id: 'a', title: 'Plan' },
        { ...note, id: 'b', title: 'plan' },
      ],
      new Map(),
    )
    expect(written.map(({ path }) => path)).toEqual(['Plan.md', 'plan 2.md'])
  })
})

describe('reading a ZIP', () => {
  it('reads what the deck writes', async () => {
    const parts = zip([{ name: 'notes/é.md', bytes: encode('hello') }], new Date())
    const entries = unzip(new Uint8Array(parts.flatMap((part) => [...part])))
    expect(entries.map(({ name }) => name)).toEqual(['notes/é.md'])
    expect(new TextDecoder().decode(await entries[0]!.read())).toBe('hello')
  })

  it('unpacks what other apps have compressed', async () => {
    // Made with Python's zipfile.
    const packed = Uint8Array.from(atob(PACKED), (letter) => letter.charCodeAt(0))
    const entries = unzip(packed)
    expect(entries.map(({ name }) => name)).toEqual(['a/b.md'])
    expect(new TextDecoder().decode(await entries[0]!.read())).toBe('tea '.repeat(50))
  })

  it('refuses something else', () => {
    expect(() => unzip(encode('not a zip, though long enough to look at'))).toThrow('not a ZIP')
    expect(() => unzip(encode('x'))).toThrow('not a ZIP')
  })
})

describe('daily notes and templates', () => {
  const add = async (input: object) => (await ok<{ note: any }>('notes_add', input)).note
  const template = async (text: string, kind = 'template', title = 'Plan') => {
    const { id } = await add({ title, text, tags: ['day'], icon: '⭐' })
    await ok('notes_organise', { action: 'change', notes: [id], template: kind })
    return id as string
  }

  it('has one note for each date', async () => {
    const note = await add({ daily: '2026-12-22' })
    expect(note).toMatchObject({ id: 'daily-2026-12-22', title: 'Tuesday 22 December 2026' })
    await refused('notes_add', { daily: '2026-12-22', text: 'x' }, 409, /daily-2026-12-22/)
    await refused('notes_add', { daily: '2026-02-30' }, 400, /invalid_input/)
    const { pages } = await ok<{ pages: object[] }>('notes_list', { outline: true })
    expect(pages).toMatchObject([{ day: '2026-12-22' }])
  })

  it('starts a day again if its note was deleted', async () => {
    await add({ daily: '2026-12-22', text: 'Old' })
    await ok('notes_organise', { action: 'delete', notes: ['daily-2026-12-22'] })
    const note = await add({ daily: '2026-12-22', text: 'New' })
    expect(note).toMatchObject({ version: 3, text: 'New' })
  })

  it('starts daily notes from the template chosen for them', async () => {
    const old = await template('Old', 'daily')
    await template('# {{title}}\n\nOn {{ Date }}, {{other}}', 'daily')
    const note = await add({ daily: '2026-12-22', text: 'Milk' })
    expect(note).toMatchObject({
      text: '# Tuesday 22 December 2026\n\nOn 22 December 2026, {{other}}\n\nMilk',
      tags: ['day'],
      icon: '⭐',
      template: 'none',
    })
    expect((await add({ daily: '2026-12-23', from: null })).text).toBe('')
    const { pages } = await ok<{ pages: { id: string; template: string }[] }>('notes_list', {
      outline: true,
    })
    expect(pages.find(({ id }) => id === old)?.template).toBe('template')
  })

  it('starts any note from a template, and leaves templates out of lists', async () => {
    const from = await template('For {{title}}', 'template', 'Meeting')
    expect(await add({ from })).toMatchObject({ title: 'Meeting' })
    expect(await add({ from, title: 'Ann' })).toMatchObject({ title: 'Ann', text: 'For Ann' })
    const plain = await add({ title: 'Plain' })
    await refused('notes_add', { from: plain.id }, 404, /template/)
    const list = async (input: object) =>
      (
        await ok<{ notes: { title: string }[] }>('notes_list', { sort: 'title', ...input })
      ).notes.map(({ title }) => title)
    expect(await list({})).toEqual(['Ann', 'Meeting', 'Plain'])
    expect(await list({ templates: true })).toEqual(['Meeting'])
  })

  it('lists daily notes by their day', async () => {
    for (const daily of ['2026-12-20', '2026-12-22', '2026-12-21']) await add({ daily })
    const { notes } = await ok<{ notes: { id: string }[] }>('notes_list', { daily: true, limit: 2 })
    expect(notes.map(({ id }) => id)).toEqual(['daily-2026-12-22', 'daily-2026-12-21'])
  })

  it('writes dates in full', () => {
    expect(longDate('2026-01-02', true)).toBe('Friday 2 January 2026')
    expect(fillIn('{{title}} $&', { date: '', title: '$1' })).toBe('$1 $&')
  })
})

describe('sharing from another app', () => {
  const share = async (init: RequestInit, signedIn = true) =>
    send('/share', {
      ...init,
      headers: signedIn ? { 'Cf-Access-Jwt-Assertion': await signToken() } : {},
    })
  const form = (values: Record<string, string>) => {
    const body = new FormData()
    for (const [name, value] of Object.entries(values)) body.set(name, value)
    return { method: 'POST', body }
  }

  it('opens the page with the words after the #, and saves nothing', async () => {
    const saved = await countSaved()
    const response = await share(
      form({ title: 'Read / this', text: 'A & b', url: 'https://example.com/?a=1#b' }),
    )
    expect(response.status).toBe(303)
    const address = response.headers.get('Location')!
    expect(address).toMatch(/^\/#\/notes\/share\?/)
    const path = address.split('/').at(-1)!
    expect(path.startsWith(SHARE_PATH)).toBe(true)
    expect(readShared(path)).toEqual({
      title: 'Read / this',
      text: 'A & b\n\nhttps://example.com/?a=1#b',
    })
    expect(await countSaved()).toBe(saved)
  })

  it('needs a sign-in, and copes with anything else', async () => {
    expect((await share(form({ text: 'x' }), false)).status).toBe(401)
    expect((await share({})).headers.get('Location')).toBe('/#/notes')
    expect((await share({ method: 'POST', body: 'x' })).status).toBe(400)
    const long = shareAddress(new Map([['text', 'x'.repeat(50_000)]]))
    const { text } = readShared(long.split('/').at(-1)!)
    expect(text.length).toBeLessThanOrEqual(10_000)
    expect(text).toMatch(/too long to share\.\)$/)
    // The address is worth more than the end of the words.
    const url = 'https://example.com/a'
    const both = shareAddress(
      new Map([
        ['text', 'x'.repeat(50_000)],
        ['url', url],
      ]),
    )
    expect(readShared(both.split('/#/notes/')[1]!).text.endsWith(url)).toBe(true)
  })
})

it('is not a way in for a command', async () => {
  expect((await command('share', {})).status).toBe(404)
})
