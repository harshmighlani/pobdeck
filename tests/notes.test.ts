import { describe, expect, it } from 'vitest'
import { blocksOf, editBlocks } from '../src/modules/notes/blocks.js'
import { fileName, readFile, writeFile } from '../src/modules/notes/files.js'
import { command } from './helpers.js'

const run = async (name: string, input: object): Promise<any> => (await command(name, input)).json()
const add = async (input: object) => (await run('notes_add', input)).note

describe('pages', () => {
  it('keeps a quick note as only its text', async () => {
    const note = await add({ text: '# Shopping\nMilk' })
    expect(note).toMatchObject({ title: '', parent: null, icon: '', cover: null })
    const { pages } = await run('notes_list', { outline: true })
    expect(pages).toMatchObject([{ id: note.id, title: 'Shopping', parent: null }])
    expect(pages[0]).not.toHaveProperty('text')
  })

  it('puts pages inside pages, and refuses a circle', async () => {
    const top = await add({ title: 'Trips' })
    const inside = await add({ title: 'Rome', parent: top.id, icon: '✈️' })
    const deeper = await add({ title: 'Packing', parent: inside.id, icon: 'list' })
    const { pages } = await run('notes_list', { outline: true })
    expect(pages.map((page: any) => [page.title, page.parent])).toEqual([
      ['Packing', inside.id],
      ['Rome', top.id],
      ['Trips', null],
    ])
    for (const parent of [top.id, deeper.id]) {
      const { error } = await run('notes_update', { id: top.id, version: 1, parent })
      expect(error.message).toContain('inside itself')
    }
    const missing = await command('notes_add', { title: 'x', parent: 'nowhere' })
    expect(missing.status).toBe(404)
  })

  it('stops pages going too deep', async () => {
    let parent: string | null = null
    for (let depth = 0; depth < 10; depth++) parent = (await add({ title: 'x', parent })).id
    expect((await command('notes_add', { title: 'x', parent })).status).toBe(409)
  })

  it('deletes the pages inside too, and one undo restores them', async () => {
    const top = await add({ title: 'Trips' })
    const inside = await add({ title: 'Rome', parent: top.id })
    await add({ title: 'Packing', parent: inside.id })
    await add({ title: 'Other' })
    const { deleted, activityId } = await run('notes_delete', { id: top.id, version: 1 })
    expect(deleted).toBe(3)
    expect((await run('notes_list', {})).noteCount).toBe(1)
    await run('undo', { activityId })
    expect((await run('notes_list', {})).noteCount).toBe(4)
  })

  it('shows a restored page at the top if the one around it is still deleted', async () => {
    const top = await add({ title: 'Trips' })
    const inside = await add({ title: 'Rome', parent: top.id })
    await run('notes_delete', { id: top.id, version: 1 })
    await run('trash_restore', { type: 'note', id: inside.id })
    const { pages } = await run('notes_list', { outline: true })
    expect(pages).toMatchObject([{ title: 'Rome', parent: null }])
    // It can still be edited, though the page it names has gone.
    const edited = await run('notes_update', { id: inside.id, version: 3, text: 'Hot' })
    expect(edited.note.text).toBe('Hot')
  })

  it('needs a title or text, and a real icon', async () => {
    expect((await command('notes_add', { icon: '⭐' })).status).toBe(400)
    expect((await command('notes_add', { title: 'x', icon: 'hello' })).status).toBe(400)
    const note = await add({ text: 'x' })
    const emptied = await command('notes_update', { id: note.id, version: 1, text: '' })
    expect(emptied.status).toBe(400)
  })

  it('finds the notes that link to one', async () => {
    const note = await add({ title: 'Rome' })
    await add({ text: `See [Rome](#/notes/${note.id}).` })
    const { results } = await run('search', { query: `#/notes/${note.id}` })
    expect(results).toHaveLength(1)
  })
})

describe('blocks', () => {
  const TEXT = '# Trip\n\nFirst.\n\n- a\n- b\n\nFirst.\n\n```\nx\n\ny\n```'

  it('gives each block an id that stays while others change', () => {
    const blocks = blocksOf(TEXT)
    expect(blocks.map(({ text }) => text)).toEqual([
      '# Trip',
      'First.',
      '- a\n- b',
      'First.',
      '```\nx\n\ny\n```',
    ])
    expect(new Set(blocks.map(({ id }) => id)).size).toBe(5)
    const list = blocks[2]!
    const changed = editBlocks(TEXT, [{ action: 'replace', block: blocks[0]!.id, text: '# Rome' }])
    expect(blocksOf(changed)[2]).toEqual(list)
  })

  it('makes several edits against what was read', () => {
    const [heading, first, list] = blocksOf(TEXT)
    expect(
      editBlocks(TEXT, [
        { action: 'delete', block: first!.id },
        { action: 'insert', after: first!.id, text: 'One' },
        { action: 'insert', after: first!.id, text: 'Two' },
        { action: 'replace', block: list!.id, text: '- c' },
        { action: 'insert', after: 'start', text: 'Top' },
        { action: 'insert', text: 'End' },
        { action: 'replace', block: heading!.id, text: '# Rome' },
      ]),
    ).toBe('Top\n\n# Rome\n\nOne\n\nTwo\n\n- c\n\nFirst.\n\n```\nx\n\ny\n```\n\nEnd')
  })

  it('edits one block with the tool, and says what the blocks are now', async () => {
    const note = await add({ title: 'Trip', text: 'One\n\nTwo' })
    const { blocks } = await run('notes_list', { id: note.id })
    const edits = [{ action: 'replace', block: blocks[1].id, text: 'Three' }]
    const result = await run('notes_update', { id: note.id, version: 1, edits })
    expect(result.note).toMatchObject({ title: 'Trip', text: 'One\n\nThree' })
    expect(result.blocks.map(({ text }: any) => text)).toEqual(['One', 'Three'])
    const stale = await command('notes_update', { id: note.id, version: 2, edits })
    expect(stale.status).toBe(404)
    for (const bad of [[{ action: 'replace', text: 'x' }], [{ action: 'insert' }]]) {
      const refused = await command('notes_update', { id: note.id, version: 2, edits: bad })
      expect(refused.status).toBe(400)
    }
  })
})

describe('files', () => {
  it('reads back what it writes', () => {
    for (const note of [
      { title: 'Trip', text: '## Plans\n\n- a' },
      { title: 'C# notes', text: '' },
      { title: 'Trip', text: '# Another heading' },
    ]) {
      expect(readFile('x.md', writeFile(note))).toEqual(note)
    }
  })

  it('names a file without a heading after itself, and tidies names', () => {
    expect(readFile('My list.md', '\uFEFFMilk\r\nEggs\r\n')).toEqual({
      title: 'My list',
      text: 'Milk\nEggs',
    })
    expect(fileName('a/b: "c"?')).toBe('a b c.md')
    expect(fileName('..')).toBe('Note.md')
  })
})
