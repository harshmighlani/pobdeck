export interface Actor {
  name: string
  via: 'ui' | 'mcp'
  client: string | null
}
export interface Note {
  id: string
  text: string
  version: number
  createdAt: string
  createdBy: Actor
  updatedAt: string
  updatedBy: Actor
}
export type Appearance = 'system' | 'light' | 'dark'
export interface Settings {
  appearance: Appearance
  version: number
}
export interface Activity {
  id: string
  summary: string
  at: string
  by: Actor
  canUndo: boolean
  changes: { type: string; id: string; title: string }[]
}
export interface ChangeDetail {
  id: string
  before: { data: Record<string, unknown>; inTrash: boolean } | null
  after: { data: Record<string, unknown>; inTrash: boolean }
}
export interface TrashItem {
  type: string
  id: string
  title: string
  deletedAt: string
  deletedBy: Actor
}

export async function runCommand<Result>(name: string, input: object = {}): Promise<Result> {
  const response = await fetch(`/api/commands/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const body = await response.json().catch(() => null)
  if (!response.ok || body === null) {
    throw new Error(body?.error?.message ?? 'The deck did not respond. Reload to sign in again.')
  }
  return body as Result
}
