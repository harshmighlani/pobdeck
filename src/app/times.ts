/** Part of a date, such as its weekday, in the words of this device's language. */
export const datePart = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { ...options, timeZone: 'UTC' })

export const describeTime = (time: string) =>
  new Date(`1970-01-01T${time}`).toLocaleTimeString(undefined, { timeStyle: 'short' })

export const describeTimes = (time: string, endTime = '') =>
  time === ''
    ? 'All day'
    : endTime === '' || endTime === time
      ? describeTime(time)
      : `${describeTime(time)} to ${describeTime(endTime)}`
