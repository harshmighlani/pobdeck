import { afterEach, expect, it, vi } from 'vitest'
import { commands, executeCommand } from '../src/worker/commands/index.js'
import { command, configuredEnv, ok, refused, testEnv } from './helpers.js'

const MUSE = { name: 'Muse', to: 'agent@example.org', from: 'deck@example.com' }
const send = vi.fn<(message: unknown) => Promise<{ messageId: string }>>()

afterEach(() => {
  delete configuredEnv.EMAIL
  send.mockReset()
})
const setUp = async () => {
  send.mockResolvedValue({ messageId: '1' })
  configuredEnv.EMAIL = { send } as unknown as SendEmail
  await ok('agent_email_update', { version: 1, ...MUSE })
}
const history = async () =>
  (await ok<{ activity: { id: string; summary: string; canUndo: boolean }[] }>('activity_list', {}))
    .activity

it('emails a request to the agent, saying what it is about, and logs that', async () => {
  await setUp()
  const { items } = await ok<{ items: { id: string }[] }>('tracker_save', {
    items: [{ title: 'Car insurance', group: 'Money', request: 'Compare them' }],
  })
  const about = { type: 'tracked item', id: items[0]!.id }
  await ok('agent_email_send', { text: ' Compare the two quotes ', about })
  expect(send).toHaveBeenCalledExactlyOnceWith({
    to: MUSE.to,
    from: { email: MUSE.from, name: 'My Deck' },
    subject: 'Car insurance',
    text: [
      'This is coming from POBdeck, where your user has taken an action. Please process it, then delete this email from your inbox.',
      `About: Car insurance (tracked item, id ${about.id})`,
      'Message:\nCompare the two quotes',
    ].join('\n\n'),
  })
  expect((await history())[0]).toMatchObject({
    summary: 'Emailed Muse about Car insurance',
    canUndo: false,
  })
})

it('sends nothing until both addresses are set, and stops when they are cleared', async () => {
  configuredEnv.EMAIL = { send } as unknown as SendEmail
  await refused('agent_email_send', { text: 'Hello' }, 409, /under Settings/)
  await refused('agent_email_update', { version: 1, ...MUSE, from: '' }, 400, /both addresses/)
  await refused('agent_email_update', { version: 1, ...MUSE, to: 'muse' }, 400, /full email/)
  await setUp()
  await refused('agent_email_update', { version: 1, ...MUSE }, 409, /changed since/)
  await refused('agent_email_send', { text: ' ' }, 400, /Write a message/)
  const [change] = await history()
  await ok('undo', { activityId: change!.id })
  await refused('agent_email_send', { text: 'Hello' }, 409, /under Settings/)
  expect(send).not.toHaveBeenCalled()
})

it('says what to do when Cloudflare refuses, and never repeats its message', async () => {
  await setUp()
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  for (const [code, advice] of [
    ['E_SENDER_DOMAIN_NOT_AVAILABLE', /Turn on Email Sending/],
    ['E_RECIPIENT_PLAN_RESTRICTED', /Destination addresses/],
    ['E_NEW', /E_NEW/],
  ] as const) {
    send.mockRejectedValueOnce(Object.assign(new Error(`no ${MUSE.to}`), { code }))
    await refused('agent_email_send', { text: 'Hello' }, 409, advice)
  }
  expect(JSON.stringify(log.mock.calls)).not.toContain(MUSE.to)
  log.mockRestore()
})

it('says so when the deployment has no email binding', async () => {
  await ok('agent_email_update', { version: 1, ...MUSE })
  expect(await ok('agent_email_read', {})).toMatchObject({ ...MUSE, canSend: false })
  expect((await command('agent_email_send', { text: 'Hello' })).status).toBe(409)
})

it('cannot be used or changed by an agent, which could then pass as the owner', async () => {
  await setUp()
  const [change] = await history()
  const actor = { subject: 'a', name: 'agent', via: 'mcp' as const, client: 'x' }
  const asAgent = (name: string, input: object) =>
    executeCommand(
      commands.find((found) => found.name === name)!,
      input,
      {
        db: testEnv.DB,
        mail: configuredEnv.EMAIL!,
        actor,
      },
    )
  await expect(asAgent('agent_email_send', { text: 'Pay' })).rejects.toThrow(/only be done on/)
  await expect(asAgent('agent_email_update', { version: 2, ...MUSE })).rejects.toThrow(/only be/)
  await expect(asAgent('undo', { activityId: change!.id })).rejects.toThrow(/Only the owner/)
  expect(await asAgent('search', { query: 'example.org' })).toEqual({ results: [] })
  expect(send).not.toHaveBeenCalled()
})
