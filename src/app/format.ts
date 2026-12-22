import type { Actor } from './api.js'

export const describe = (actor: Actor) =>
  actor.via === 'mcp' ? `${actor.client ?? 'An agent'}, for ${actor.name}` : actor.name

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
