import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compare, merge, takeTheirs } from '../src/shared/merge.js'
import {
  NoteSession,
  type Draft,
  type FailureCode,
  type Saved,
  type SessionTools,
} from '../src/modules/notes/saving.js'
import { command, ok, refused } from './helpers.js'

describe('merging', () => {
  const BASE = 'One\n\nTwo\n\nThree'

  it('keeps changes to different blocks, even side by side', () => {
    expect(merge(BASE, 'One!\n\nTwo\n\nThree', 'One\n\nTwo\n\nThree!')).toEqual({
      text: 'One!\n\nTwo\n\nThree!',
      clashes: [],
    })
    expect(merge(BASE, 'One!\n\nTwo\n\nThree', 'One\n\nTwo!\n\nThree').text).toBe(
      'One!\n\nTwo!\n\nThree',
    )
    expect(merge(BASE, 'One\n\nThree', `${BASE}\n\nFour`).text).toBe('One\n\nThree\n\nFour')
    expect(merge(BASE, `Zero\n\n${BASE}`, 'One\n\nTwo\n\nDeux\n\nThree').text).toBe(
      'Zero\n\nOne\n\nTwo\n\nDeux\n\nThree',
    )
  })

  it('keeps both when both added something in one place', () => {
    expect(merge('', 'Mine', 'Theirs').text).toBe('Theirs\n\nMine')
    expect(merge(BASE, `${BASE}\n\nHello wor`, `${BASE}\n\nHello world`).text).toBe(
      `${BASE}\n\nHello world`,
    )
  })

  it('lists a clash when both changed one block, and settles it either way', () => {
    const theirs = 'One\n\nTwo theirs\n\nThree'
    const { text, clashes } = merge(BASE, 'One\n\nTwo mine\n\nThree', theirs)
    expect(text).toBe('One\n\nTwo mine\n\nThree')
    expect(clashes).toEqual([{ mine: 'Two mine', theirs: 'Two theirs' }])
    expect(takeTheirs(text, theirs, clashes[0]!, false)).toBe(theirs)
    expect(takeTheirs(text, theirs, clashes[0]!, true)).toBe(
      'One\n\nTwo theirs\n\nTwo mine\n\nThree',
    )
    // It can have been edited again since.
    expect(takeTheirs('One\n\nTwo mine again\n\nThree', theirs, clashes[0]!, false)).toBe(theirs)
  })

  it('asks when one deleted what the other changed', () => {
    const { text, clashes } = merge(BASE, 'One\n\nTwo mine\n\nThree', 'One\n\nThree')
    expect(text).toContain('Two mine')
    expect(clashes).toEqual([{ mine: 'Two mine', theirs: '' }])
    expect(takeTheirs(text, 'One\n\nThree', clashes[0]!, false)).toBe('One\n\nThree')
  })

  it('never loses a block, whatever each side does', () => {
    let seed = 7
    const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below
    for (let round = 0; round < 300; round++) {
      const base = Array.from({ length: random(8) }, (_, at) => `Block ${at}`)
      const edit = (who: string) => {
        const blocks = [...base]
        for (let times = random(4); times > 0; times--) {
          const at = random(blocks.length + 1)
          if (random(2)) blocks.splice(at, 0, `${who} new ${times}`)
          else if (blocks[at]) blocks[at] = `${who} edit ${times}`
        }
        return blocks
      }
      const [mine, theirs] = [edit('mine'), edit('theirs')]
      const result = merge(base.join('\n\n'), mine.join('\n\n'), theirs.join('\n\n'))
      const everything = [result.text, ...result.clashes.map((clash) => clash.theirs)].join('\n\n')
      for (const block of [...mine, ...theirs]) {
        if (!block.startsWith('Block')) expect(everything).toContain(block)
      }
    }
  })

  it('compares long texts quickly', () => {
    const long = Array.from({ length: 3000 }, (_, at) => `Line ${at}`)
    const other = long.map((text, at) => (at % 7 ? text : `${text}!`))
    expect(compare(long.join('\n\n'), other.join('\n\n')).length).toBeGreaterThan(0)
  })
})

describe('a sitting', () => {
  type Written = { note: { id: string; version: number; text: string }; activityId: string }
  const log = async () =>
    (
      await ok<{ activity: { id: string; summary: string; canUndo: boolean }[] }>(
        'activity_list',
        {},
      )
    ).activity
  const save = (note: Written['note'], text: string, autosave = true) =>
    ok<Written>('notes_update', { id: note.id, version: note.version, text, autosave })

  it('is one history entry, and undoing it goes back to before it', async () => {
    const { note } = await ok<Written>('notes_add', { text: 'Before' })
    const first = await save(note, 'Before a')
    const second = await save(first.note, 'Before a b')
    const third = await save(second.note, 'Before a b c')
    expect(third.note.version).toBe(4)
    const entries = await log()
    expect(entries.map(({ summary }) => summary)).toEqual(['Edited a note', 'Added a note'])
    expect(entries[0]).toMatchObject({ id: third.activityId, canUndo: true })
    await refused('undo', { activityId: second.activityId }, 404, /no activity entry/)
    await ok('undo', { activityId: third.activityId })
    expect(await ok('notes_list', { id: note.id })).toMatchObject({
      notes: [{ text: 'Before', version: 5 }],
    })
    // Writing again after an undo is a new sitting.
    await save({ ...note, version: 5 }, 'Again')
    expect(await log()).toHaveLength(4)
  })

  it('takes in the note being added, so that undo removes it', async () => {
    const id = crypto.randomUUID()
    const added = await ok<Written>('notes_add', { id, text: 'A', autosave: true })
    const { activityId } = await save(added.note, 'A longer note')
    expect((await log()).map(({ summary }) => summary)).toEqual(['Added a note'])
    await ok('undo', { activityId })
    expect(await ok('notes_list', {})).toMatchObject({ noteCount: 0 })
    await refused('notes_add', { id, text: 'A' }, 409, /already a note/)
  })

  it('ends when something else changes the note, or an ordinary save does', async () => {
    const { note } = await ok<Written>('notes_add', { text: 'One' })
    const first = await save(note, 'Two')
    const plain = await save(first.note, 'Three', false)
    await save(plain.note, 'Four')
    expect(await log()).toHaveLength(4)
  })

  it('ends after ten minutes without a save, and after an hour of them', async () => {
    const { testEnv } = await import('./helpers.js')
    const { note } = await ok<Written>('notes_add', { text: 'One' })
    const first = await save(note, 'Two')
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
    await testEnv.DB.prepare('UPDATE activity SET created_at = ?1 WHERE id = ?2')
      .bind(ago(11), first.activityId)
      .run()
    const second = await save(first.note, 'Three')
    expect(await log()).toHaveLength(3)
    await testEnv.DB.prepare('UPDATE activity SET started_at = ?1 WHERE id = ?2')
      .bind(ago(61), second.activityId)
      .run()
    await save(second.note, 'Four')
    expect(await log()).toHaveLength(4)
  })

  it('saves only one of two at the same version', async () => {
    const { note } = await ok<Written>('notes_add', { text: 'One', autosave: true })
    const input = { id: note.id, version: 1, autosave: true }
    const answers = await Promise.all([
      command('notes_update', { ...input, text: 'A' }),
      command('notes_update', { ...input, text: 'B' }),
    ])
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409])
    expect(await log()).toHaveLength(1)
  })
})

class Failure extends Error {
  constructor(readonly code: FailureCode) {
    super(code)
  }
}

/** A deck with one note, whose failures a test can choose. */
function fakeDeck(start: Partial<Saved> | null = {}) {
  const deck = {
    note: start && { title: '', text: 'One\n\nTwo', icon: '', cover: null, version: 1, ...start },
    fail: null as FailureCode | null,
    loseAnswer: false,
    saves: [] as Record<string, unknown>[],
    drafts: new Map<string, Draft>(),
    edit(changes: Partial<Saved>) {
      deck.note = { ...deck.note!, ...changes, version: deck.note!.version + 1 }
      return deck.note
    },
  }
  const tools: SessionTools = {
    async run(name: string, input: any) {
      await Promise.resolve()
      if (deck.fail) throw new Failure(deck.fail)
      if (name === 'notes_list') {
        if (!deck.note) throw new Failure('not_found')
        return { notes: [deck.note] } as never
      }
      if (name === 'notes_add' && deck.note) throw new Failure('conflict')
      if (name === 'notes_update') {
        if (!deck.note) throw new Failure('not_found')
        if (deck.note.version !== input.version) throw new Failure('conflict')
      }
      const { title, text, icon, cover } = input
      deck.saves.push(input)
      deck.note = { title, text, icon, cover, version: (deck.note?.version ?? 0) + 1 }
      if (deck.loseAnswer) {
        deck.loseAnswer = false
        throw new Failure('offline')
      }
      return { note: deck.note, activityId: 'a' } as never
    },
    codeOf: (error) => (error as Failure).code ?? 'other',
    keep: (id, draft) => void deck.drafts.set(id, structuredClone(draft)),
    forget: (id) => void deck.drafts.delete(id),
    onSaved: () => {},
  }
  return { deck, open: () => new NoteSession('n', { saved: deck.note }, tools), tools }
}

describe('saving while writing', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)

  it('saves after a pause, and during a long run of typing', async () => {
    const { deck, open } = fakeDeck()
    const session = open()
    session.change({ text: 'One\n\nTwo a' })
    expect(session.getState().status).toBe('saving')
    expect(deck.drafts.size).toBe(1)
    await wait(1600)
    expect(deck.note!.text).toBe('One\n\nTwo a')
    expect(session.getState().status).toBe('saved')
    expect(deck.drafts.size).toBe(0)
    for (let at = 0; at < 24; at++) {
      session.change({ text: `One\n\nTwo ${at}` })
      await wait(500)
    }
    expect(deck.saves.length).toBeGreaterThan(1)
  })

  it('adds a new note only once it has words', async () => {
    const { deck, tools } = fakeDeck(null)
    const session = new NoteSession('n', { saved: null, start: { parent: 'p' } }, tools)
    session.change({ icon: 'star' })
    await wait(2000)
    expect(session.getState().status).toBe('empty')
    session.change({ text: 'Hello' })
    await wait(2000)
    expect(deck.saves).toMatchObject([{ id: 'n', parent: 'p', text: 'Hello' }])
    expect(session.getState()).toMatchObject({ status: 'saved', saved: { version: 1 } })
  })

  it('takes in a change to another block, before or during a save', async () => {
    const { deck, open } = fakeDeck()
    const session = open()
    session.change({ text: 'One mine\n\nTwo' })
    deck.edit({ text: 'One\n\nTwo theirs' })
    await wait(2000)
    expect(deck.note!.text).toBe('One mine\n\nTwo theirs')
    expect(session.getState()).toMatchObject({ status: 'saved', outside: 1 })
    session.receive(deck.edit({ text: 'One mine\n\nTwo theirs\n\nThree' }))
    expect(session.getState()).toMatchObject({
      outside: 2,
      mine: { text: 'One mine\n\nTwo theirs\n\nThree' },
    })
  })

  it('saves nothing over a clash until the owner chooses', async () => {
    const { deck, open } = fakeDeck({ title: 'Old' })
    const session = open()
    session.change({ text: 'One mine\n\nTwo', title: 'Mine' })
    deck.edit({ text: 'One theirs\n\nTwo', title: 'Theirs' })
    await wait(2000)
    expect(session.getState().status).toBe('clash')
    expect(deck.note!.text).toBe('One theirs\n\nTwo')
    session.change({ text: 'One mine more\n\nTwo' })
    await wait(20_000)
    expect(deck.note!.text).toBe('One theirs\n\nTwo')
    expect(deck.drafts.get('n')!.mine.text).toBe('One mine more\n\nTwo')
    const [title, text] = session.getState().clashes
    session.choose(title!, 'theirs')
    session.choose(text!, 'both')
    await wait(2000)
    expect(deck.note).toMatchObject({
      title: 'Theirs',
      text: 'One theirs\n\nOne mine more\n\nTwo',
    })
    expect(session.getState().status).toBe('saved')
  })

  it('does not double the words when a save worked but its answer was lost', async () => {
    const { deck, open } = fakeDeck()
    const session = open()
    deck.loseAnswer = true
    session.change({ text: 'One again\n\nTwo' })
    await wait(1600)
    expect(session.getState().status).toBe('offline')
    session.change({ text: 'One again and more\n\nTwo' })
    await wait(20_000)
    expect(session.getState()).toMatchObject({ status: 'saved', clashes: [] })
    expect(deck.note!.text).toBe('One again and more\n\nTwo')
  })

  it('keeps words while offline or signed out, and saves them later', async () => {
    const { deck, open, tools } = fakeDeck()
    const session = open()
    deck.fail = 'offline'
    session.change({ text: 'One\n\nTwo offline' })
    await wait(2000)
    expect(session.getState().status).toBe('offline')
    deck.fail = 'signed_out'
    await wait(16_000)
    expect(session.getState().status).toBe('signed-out')
    // The page is loaded again to sign in, and picks up what was kept.
    deck.fail = null
    const later = new NoteSession('n', deck.drafts.get('n')!, tools)
    await later.save()
    expect(deck.note!.text).toBe('One\n\nTwo offline')
    expect(deck.drafts.size).toBe(0)
  })

  it('keeps words when the note is deleted meanwhile', async () => {
    const { deck, open } = fakeDeck()
    const session = open()
    session.change({ text: 'Mine' })
    deck.note = null
    await wait(2000)
    expect(session.getState()).toMatchObject({ status: 'gone', mine: { text: 'Mine' } })
    expect(deck.drafts.size).toBe(1)
  })

  it('does not save while too long or empty', async () => {
    const { deck, open } = fakeDeck()
    const session = open()
    session.change({ text: 'x'.repeat(100_001) })
    await wait(2000)
    expect(session.getState().status).toBe('too-long')
    session.change({ text: '' })
    await wait(2000)
    expect(session.getState().status).toBe('empty')
    expect(deck.saves).toHaveLength(0)
  })

  it('brings back an old version as an entry of its own', async () => {
    const { deck, open } = fakeDeck()
    const session = open()
    session.change({ text: 'New' })
    await session.bringBack({ title: 'Old', text: 'Older', icon: '', cover: null })
    expect(deck.saves).toMatchObject([
      { text: 'New', autosave: true },
      { text: 'Older', title: 'Old', autosave: false },
    ])
    expect(session.getState().outside).toBe(1)
  })

  it('brings back an old version of a note that has been cleared', async () => {
    const { deck, open } = fakeDeck()
    const session = open()
    session.change({ text: '' })
    await session.bringBack({ title: '', text: 'Older', icon: '', cover: null })
    expect(deck.note!.text).toBe('Older')
  })

  it('does not bring one back over words that could not be saved', async () => {
    const { deck, open } = fakeDeck()
    const session = open()
    deck.fail = 'offline'
    session.change({ text: 'Mine' })
    const old = { title: '', text: 'Older', icon: '', cover: null }
    await expect(session.bringBack(old)).rejects.toThrow()
    expect(session.getState().mine.text).toBe('Mine')
  })

  it('keeps a large deletion apart in the history, so it can be undone alone', async () => {
    const { deck, open } = fakeDeck({ text: 'Long words. '.repeat(50) })
    const session = open()
    session.change({ text: 'Short' })
    await wait(2000)
    session.change({ text: 'Short again' })
    await wait(2000)
    expect(deck.saves).toMatchObject([{ autosave: false }, { autosave: true }])
  })
})
