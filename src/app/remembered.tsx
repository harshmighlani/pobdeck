import { useState } from 'react'

/** A choice about how a page looks, kept in this browser. It may be lost, so it must not matter. */
export function useRemembered<Value>(name: string, start: Value) {
  const key = `pobdeck:look:${name}`
  const [value, setValue] = useState<Value>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null') ?? start
    } catch {
      return start
    }
  })
  const change = (next: Value) => {
    setValue(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      // Only this visit remembers it.
    }
  }
  return [value, change] as const
}
