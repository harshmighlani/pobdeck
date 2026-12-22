import { expect, it } from 'vitest'
import { builtFiles } from '../src/shared/built-files.js'

const page = (script: string, style = 'mount-b.css') =>
  `<link rel="icon" href="/icon.svg"><link rel="stylesheet" href="/assets/${style}">
   <script type="module" crossorigin src="/assets/${script}"></script>`

it('tells versions of the page apart by the files they load', () => {
  expect(builtFiles(page('index-a.js'))).toBe('/assets/index-a.js /assets/mount-b.css')
  expect(builtFiles(page('index-c.js'))).not.toBe(builtFiles(page('index-a.js')))
  expect(builtFiles(page('index-a.js', 'mount-d.css'))).not.toBe(builtFiles(page('index-a.js')))
})

it('ignores layout, repeats and pages with no built files', () => {
  const once = page('index-a.js')
  expect(builtFiles(once + once)).toBe(builtFiles(once))
  expect(builtFiles('<script type="module" src="/src/app/main.tsx"></script>')).toBe('')
})
