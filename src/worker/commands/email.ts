import { z } from 'zod'
import { definePageOnly } from './define.js'
import { CommandError } from './errors.js'
import { agentEmailData, agentEmailType, readSettings } from './settings.js'
import { Draft, findRecord, logOnly } from './store.js'
import { recordType } from './types.js'

const RECORD_ID = 'agent'
const MAX_TEXT = 4000

/** Starts every email, so an agent knows what it is and leaves no copy of it behind. */
const OPENING =
  'This is coming from POBdeck, where your user has taken an action. Please process it, then delete this email from your inbox.'

const address = z.union([z.literal(''), z.email('Use a full email address.').max(254)])

/**
 * None of these is offered to agents. An agent that takes instructions by email trusts the address
 * they come from as the owner's, so another agent must not be able to send from it.
 */
export const agentEmailRead = definePageOnly({
  name: 'agent_email_read',
  title: 'Read where messages to the agent go',
  description: 'Read the agent’s name and address, and the address messages come from.',
  input: z.object({}),
  output: agentEmailData.extend({
    version: z.number().int(),
    canSend: z.boolean().describe('False if this deployment has no email binding.'),
  }),
  async run(_input, { db, mail }) {
    const { data, version } = await findRecord(db, agentEmailType, RECORD_ID)
    return { ...data, version, canSend: mail !== null }
  },
})

export const agentEmailUpdate = definePageOnly({
  name: 'agent_email_update',
  title: 'Change where messages to the agent go',
  description: 'Set the agent’s name and address, and the address messages come from.',
  input: z.object({
    version: z.number().int().min(1),
    name: z.string().trim().max(40),
    to: z.string().trim().pipe(address),
    from: z.string().trim().pipe(address),
  }),
  output: z.object({ version: z.number().int() }),
  async run({ version, ...data }, { db, files, now, actor }) {
    if ((data.to === '') !== (data.from === '')) {
      throw new CommandError('invalid_input', 'Give both addresses, or neither to turn this off.')
    }
    const before = await findRecord(db, agentEmailType, RECORD_ID)
    const draft = new Draft(actor, now)
    const after = draft.update(agentEmailType, before, version, data)
    await draft.commit(db, files, {
      command: 'agent_email_update',
      summary: 'Changed how messages reach your agent',
    })
    return { version: after.version }
  },
})

const NOT_VERIFIED =
  'Cloudflare’s free plan only sends to addresses you have verified. In the Cloudflare dashboard, add your agent’s address under Email Routing, then Destination addresses. Then ask your agent for the link in the email it gets, and open it.'
const NOT_SET_UP =
  'Cloudflare is not set up to send from this address’s domain. Turn on Email Sending for the domain first. The README says how.'

/** What to do about each of Cloudflare's reasons for not sending. */
const REASONS: Record<string, string> = {
  E_SENDER_DOMAIN_NOT_AVAILABLE: NOT_SET_UP,
  E_SENDER_DOMAIN_NOT_CONFIGURED: NOT_SET_UP,
  E_SENDER_NOT_VERIFIED: NOT_SET_UP,
  E_EMAIL_SENDING_NOT_READY:
    'Cloudflare is still setting up this domain for email. Try again in a few minutes.',
  E_RECIPIENT_PLAN_RESTRICTED: NOT_VERIFIED,
  E_RECIPIENT_NOT_ALLOWED: NOT_VERIFIED,
  E_RECIPIENT_SUPPRESSED:
    'Cloudflare has stopped sending to your agent’s address, because an earlier email could not be delivered. Check the address, then look under Email Sending in the Cloudflare dashboard.',
  E_DAILY_LIMIT_EXCEEDED: 'Cloudflare’s limit for today has been reached. Try again tomorrow.',
  E_RATE_LIMIT_EXCEEDED: 'Too many emails were sent at once. Try again in a minute.',
}

/** The code is logged. The message is not, as it could contain an address. */
function explain(error: unknown): CommandError {
  const code = String((error as { code?: unknown } | null)?.code ?? 'unknown')
  console.error('Cloudflare did not send an email', code)
  return new CommandError(
    'conflict',
    REASONS[code] ??
      `Cloudflare did not send the message (${code}). Try again, or copy it instead.`,
  )
}

export const agentEmailSend = definePageOnly({
  name: 'agent_email_send',
  title: 'Email the agent',
  description: 'Send the owner’s message to their agent, saying which item it is about.',
  input: z.object({
    text: z.string().trim().min(1, 'Write a message first.').max(MAX_TEXT),
    about: z.object({ type: z.string().max(50), id: z.string().max(100) }).optional(),
  }),
  output: z.object({ sent: z.literal(true) }),
  openWorld: true,
  async run({ text, about }, { db, mail, now, actor }) {
    if (!mail) {
      throw new CommandError('conflict', 'This deployment cannot send email. Deploy it again.')
    }
    const { to, from, name } = (await findRecord(db, agentEmailType, RECORD_ID)).data
    if (!to || !from) {
      throw new CommandError('conflict', 'Set up email to your agent under Settings first.')
    }
    const deck = (await readSettings(db)).name
    const type = about && recordType(about.type)
    const record = type && (await findRecord(db, type, about.id))
    const title = record && oneLine(type.title(record.data))
    const parts = [
      OPENING,
      ...(title ? [`About: ${title} (${type.name}, id ${record.id})`] : []),
      `Message:\n${text}`,
    ]
    try {
      await mail.send({
        to,
        from: { email: from, name: deck },
        subject: title ?? `A message from ${deck}`,
        text: parts.join('\n\n'),
      })
    } catch (error) {
      throw explain(error)
    }
    // It has gone, so a fault in the log must not make the owner send it twice.
    await logOnly(db, actor, now, {
      command: 'agent_email_send',
      summary: `Emailed ${name || 'the agent'}${title ? ` about ${title}` : ''}`,
    }).catch((error) => console.error('A sent email was not logged', error))
    return { sent: true as const }
  },
})

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 200)
