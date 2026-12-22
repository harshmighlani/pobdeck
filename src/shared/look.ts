/** How a widget looks, apart from its content. */
export const HEIGHTS = ['fit', 'fixed'] as const
export type Height = (typeof HEIGHTS)[number]
export const STYLES = ['card', 'highlight', 'plain'] as const
export type Style = (typeof STYLES)[number]
