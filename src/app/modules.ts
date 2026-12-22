import type { ModuleUi } from './deck.js'

const modules = Object.values(
  import.meta.glob<ModuleUi>('../modules/*/ui.tsx', { eager: true, import: 'default' }),
)

export const widgetComponents = Object.assign(
  {},
  ...modules.map((ui) => ui.widgets),
) as NonNullable<ModuleUi['widgets']>

export const screens = modules.flatMap(({ screen }) => screen ?? [])

export const resultTypes: NonNullable<ModuleUi['results']> = Object.assign(
  {},
  ...modules.map(({ results }) => results),
)

export const quickAdds = modules
  .flatMap(({ quickAdd }) => quickAdd ?? [])
  .sort((a, b) => a.order - b.order)

export const settingEditors: NonNullable<ModuleUi['editors']> = Object.assign(
  {},
  ...modules.map(({ editors }) => editors),
)

export const addPicture = modules.find((ui) => ui.addPicture)?.addPicture

export const makeTask = modules.find((ui) => ui.makeTask)?.makeTask

export const dayPages = modules.flatMap(({ dayPage }) => dayPage ?? [])

export const exporters = modules.flatMap(({ exportFiles }) => exportFiles ?? [])

export const linkTargets = modules.flatMap(({ linkTargets }) => linkTargets ?? [])

/** Widget types whose title the dashboard leaves out. */
export const ownTitles = new Set(modules.flatMap(({ ownTitle }) => ownTitle ?? []))
