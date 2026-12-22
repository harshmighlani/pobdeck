/**
 * Saves made while the owner types. The page already shows them, so they need not make it load
 * everything again each time.
 */
const own = new Set<string>()
let lastOwn = 0
/** Once typing has stopped for this long, the rest of the page catches up. */
const QUIET_MS = 20_000

export function savedQuietly(activityId: string) {
  own.add(activityId)
  lastOwn = Date.now()
}
export const isOwn = (activityId: string) => own.has(activityId)
export const isQuiet = () => Date.now() - lastOwn > QUIET_MS

const listeners = new Set<() => void>()
/** For code outside React that has changed something the page should show. */
export const askToRefresh = () => listeners.forEach((listener) => listener())
export function onAsked(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
