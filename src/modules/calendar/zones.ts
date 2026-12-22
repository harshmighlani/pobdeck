/** Times on a clock are strings such as 2026-12-22T09:30, with no zone. */
const toClock = (ms: number) => new Date(ms).toISOString().slice(0, 16)
const fromClock = (clock: string) => Date.parse(`${clock}:00Z`)

const formats = new Map<string, Intl.DateTimeFormat>()

function format(zone: string) {
  let found = formats.get(zone)
  if (!found) {
    found = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
    formats.set(zone, found)
  }
  return found
}

/** Looking up a zone is slow, and its offset only changes a few times a year. */
function readOffset(zone: string, moment: number): number {
  const parts = Object.fromEntries(
    format(zone)
      .formatToParts(moment)
      .map(({ type, value }) => [type, value]),
  )
  const clock = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
  return fromClock(clock) - Math.floor(moment / 60_000) * 60_000
}

const HOURS = 3_600_000
const offsets = new Map<string, Map<number, number>>()

/** How far ahead of UTC the zone is, in milliseconds. */
function offsetAt(zone: string, moment: number): number {
  let known = offsets.get(zone)
  if (!known) offsets.set(zone, (known = new Map()))
  const startOf = (day: number) => {
    let offset = known.get(day)
    if (offset === undefined) known.set(day, (offset = readOffset(zone, day * 24 * HOURS)))
    return offset
  }
  const day = Math.floor(moment / (24 * HOURS))
  const offset = startOf(day)
  // Only a day when the clocks change needs a closer look.
  return offset === startOf(day + 1) ? offset : readOffset(zone, moment)
}

/** What a clock in the zone shows at a moment. */
export const clockAt = (zone: string, moment: number): string =>
  toClock(zone === 'UTC' ? moment : moment + offsetAt(zone, moment))

/**
 * The moment a clock in the zone shows this time. When clocks go back and it happens twice, the
 * first. When they go forward and it never happens, the time by the old offset. Both as RFC 5545.
 */
export function momentOf(zone: string, clock: string): number {
  const asUtc = fromClock(clock)
  if (zone === 'UTC') return asUtc
  const before = offsetAt(zone, asUtc - 24 * HOURS)
  const early = asUtc - before
  if (offsetAt(zone, early) === before) return early
  const after = offsetAt(zone, asUtc + 24 * HOURS)
  const late = asUtc - after
  return offsetAt(zone, late) === after ? late : early
}

/** Outlook names zones as Windows does. */
const WINDOWS: Record<string, string> = {
  'Dateline Standard Time': 'Etc/GMT+12',
  'Hawaiian Standard Time': 'Pacific/Honolulu',
  'Alaskan Standard Time': 'America/Anchorage',
  'Pacific Standard Time': 'America/Los_Angeles',
  'Pacific Standard Time (Mexico)': 'America/Tijuana',
  'US Mountain Standard Time': 'America/Phoenix',
  'Mountain Standard Time': 'America/Denver',
  'Mountain Standard Time (Mexico)': 'America/Mazatlan',
  'Central Standard Time': 'America/Chicago',
  'Central Standard Time (Mexico)': 'America/Mexico_City',
  'Central America Standard Time': 'America/Guatemala',
  'Canada Central Standard Time': 'America/Regina',
  'SA Pacific Standard Time': 'America/Bogota',
  'Eastern Standard Time': 'America/New_York',
  'US Eastern Standard Time': 'America/Indianapolis',
  'Atlantic Standard Time': 'America/Halifax',
  'Venezuela Standard Time': 'America/Caracas',
  'SA Western Standard Time': 'America/La_Paz',
  'Pacific SA Standard Time': 'America/Santiago',
  'Newfoundland Standard Time': 'America/St_Johns',
  'E. South America Standard Time': 'America/Sao_Paulo',
  'Argentina Standard Time': 'America/Buenos_Aires',
  'SA Eastern Standard Time': 'America/Cayenne',
  'Greenland Standard Time': 'America/Godthab',
  'Montevideo Standard Time': 'America/Montevideo',
  'Azores Standard Time': 'Atlantic/Azores',
  'Cape Verde Standard Time': 'Atlantic/Cape_Verde',
  'GMT Standard Time': 'Europe/London',
  'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'Morocco Standard Time': 'Africa/Casablanca',
  'W. Europe Standard Time': 'Europe/Berlin',
  'Central Europe Standard Time': 'Europe/Budapest',
  'Romance Standard Time': 'Europe/Paris',
  'Central European Standard Time': 'Europe/Warsaw',
  'W. Central Africa Standard Time': 'Africa/Lagos',
  'GTB Standard Time': 'Europe/Bucharest',
  'FLE Standard Time': 'Europe/Kiev',
  'E. Europe Standard Time': 'Europe/Chisinau',
  'Middle East Standard Time': 'Asia/Beirut',
  'Egypt Standard Time': 'Africa/Cairo',
  'South Africa Standard Time': 'Africa/Johannesburg',
  'Israel Standard Time': 'Asia/Jerusalem',
  'Jordan Standard Time': 'Asia/Amman',
  'Kaliningrad Standard Time': 'Europe/Kaliningrad',
  'Turkey Standard Time': 'Europe/Istanbul',
  'Arabic Standard Time': 'Asia/Baghdad',
  'Arab Standard Time': 'Asia/Riyadh',
  'Belarus Standard Time': 'Europe/Minsk',
  'Russian Standard Time': 'Europe/Moscow',
  'E. Africa Standard Time': 'Africa/Nairobi',
  'Iran Standard Time': 'Asia/Tehran',
  'Arabian Standard Time': 'Asia/Dubai',
  'Mauritius Standard Time': 'Indian/Mauritius',
  'Georgian Standard Time': 'Asia/Tbilisi',
  'Caucasus Standard Time': 'Asia/Yerevan',
  'Afghanistan Standard Time': 'Asia/Kabul',
  'West Asia Standard Time': 'Asia/Tashkent',
  'Pakistan Standard Time': 'Asia/Karachi',
  'India Standard Time': 'Asia/Calcutta',
  'Sri Lanka Standard Time': 'Asia/Colombo',
  'Nepal Standard Time': 'Asia/Katmandu',
  'Bangladesh Standard Time': 'Asia/Dhaka',
  'Myanmar Standard Time': 'Asia/Rangoon',
  'SE Asia Standard Time': 'Asia/Bangkok',
  'China Standard Time': 'Asia/Shanghai',
  'Singapore Standard Time': 'Asia/Singapore',
  'Taipei Standard Time': 'Asia/Taipei',
  'W. Australia Standard Time': 'Australia/Perth',
  'Tokyo Standard Time': 'Asia/Tokyo',
  'Korea Standard Time': 'Asia/Seoul',
  'Cen. Australia Standard Time': 'Australia/Adelaide',
  'AUS Central Standard Time': 'Australia/Darwin',
  'E. Australia Standard Time': 'Australia/Brisbane',
  'AUS Eastern Standard Time': 'Australia/Sydney',
  'Tasmania Standard Time': 'Australia/Hobart',
  'West Pacific Standard Time': 'Pacific/Port_Moresby',
  'New Zealand Standard Time': 'Pacific/Auckland',
  'Fiji Standard Time': 'Pacific/Fiji',
  'Tonga Standard Time': 'Pacific/Tongatapu',
}

function known(name: string): string | null {
  try {
    format(name)
    return name
  } catch {
    return null
  }
}

/** The standard name of a zone, from the name a calendar gives it. */
export function zoneNamed(name: string): string | null {
  const plain = name.trim()
  if (/^(z|utc|gmt|etc\/utc|\(utc\).*)$/i.test(plain)) return 'UTC'
  const windows = WINDOWS[plain]
  // Some calendars put their own name in front, as in /example.org/20260101/Europe/London.
  const end = /([A-Za-z_]+\/[A-Za-z_+\-\d]+(?:\/[A-Za-z_]+)?)$/.exec(plain)?.[1]
  return windows ?? known(plain) ?? (end ? known(end) : null)
}

/** A zone whose clocks are this far ahead of UTC, in minutes, in the middle of January and July. */
export function zoneLike(january: number, july: number): string | null {
  const year = new Date().getUTCFullYear()
  const matches = (zone: string) =>
    offsetAt(zone, Date.UTC(year, 0, 15)) === january * 60_000 &&
    offsetAt(zone, Date.UTC(year, 6, 15)) === july * 60_000
  return Object.values(WINDOWS).find(matches) ?? null
}
