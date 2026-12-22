export const OPEN_STATUSES = ['needs_you', 'watching', 'waiting'] as const
export const STATUSES = [...OPEN_STATUSES, 'done'] as const
export type Status = (typeof STATUSES)[number]
