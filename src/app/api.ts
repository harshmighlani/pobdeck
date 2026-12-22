export interface Actor {
  name: string
  via: 'ui' | 'mcp'
  client: string | null
}
export interface Note {
  id: string
  text: string
  createdAt: string
  createdBy: Actor
}
export interface Activity {
  id: string
  summary: string
  at: string
  by: Actor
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
