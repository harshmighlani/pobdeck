import { ICON_NAMES, type IconName } from './icons.js'

/** What agents are told about an icon that can be a built-in one or an emoji. */
export const PAGE_ICON = `One emoji, or one of these names: ${ICON_NAMES.join(', ')}. Empty for none.`
export const MAX_PAGE_ICON = 16

export const isIconName = (icon: string): icon is IconName =>
  (ICON_NAMES as readonly string[]).includes(icon)

/** An emoji or the name of a built-in icon, and not words. */
export const isPageIcon = (icon: string) =>
  icon === '' || isIconName(icon) || (!/[\p{L}\s<>&]/u.test(icon) && /\p{Emoji}/u.test(icon))
