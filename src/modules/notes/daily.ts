/** There is one daily note for each date, because its id is the date. */
const DAILY = /^daily-(\d{4}-\d\d-\d\d)$/
export const dailyId = (date: string) => `daily-${date}`
export function dayOf(id: string): string | null {
  const date = DAILY.exec(id)?.[1]
  return date && !Number.isNaN(Date.parse(date)) ? date : null
}

/** Such as 22 December 2026. The same on every device, because it is saved in the note. */
export const longDate = (date: string, weekday = false) =>
  new Date(`${date}T00:00:00Z`)
    .toLocaleDateString('en-GB', {
      ...(weekday && { weekday: 'long' }),
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })
    .replace(',', '')

/** Fills in {{date}} and {{title}} in a template. */
export const fillIn = (text: string, values: { date: string; title: string }) =>
  text.replace(
    /\{\{\s*(date|title)\s*\}\}/gi,
    (_, name: string) => values[name.toLowerCase() as keyof typeof values],
  )
