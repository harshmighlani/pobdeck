import type { ModuleUi } from './deck.js'

const modules = Object.values(
  import.meta.glob<ModuleUi>('../modules/*/ui.tsx', { eager: true, import: 'default' }),
)

export const widgetComponents = Object.assign(
  {},
  ...modules.map((ui) => ui.widgets),
) as NonNullable<ModuleUi['widgets']>

export const screens = modules.flatMap(({ screen }) => screen ?? [])
