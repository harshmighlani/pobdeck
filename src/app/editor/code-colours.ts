import { Extension } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import bash from 'highlight.js/lib/languages/bash'
import csharp from 'highlight.js/lib/languages/csharp'
import css from 'highlight.js/lib/languages/css'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import powershell from 'highlight.js/lib/languages/powershell'
import python from 'highlight.js/lib/languages/python'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'
import { createLowlight } from 'lowlight'

/** What code can be coloured as. Each adds to the download, so these are the usual ones. */
export const LANGUAGES = {
  bash: 'Bash',
  csharp: 'C#',
  css: 'CSS',
  xml: 'HTML or XML',
  javascript: 'JavaScript',
  json: 'JSON',
  powershell: 'PowerShell',
  python: 'Python',
  sql: 'SQL',
  typescript: 'TypeScript',
  yaml: 'YAML',
}
const lowlight = createLowlight({
  bash,
  csharp,
  css,
  xml,
  javascript,
  json,
  powershell,
  python,
  sql,
  typescript,
  yaml,
})

/** The first word names the language. Anything after it is for other apps. */
export const languageOf = (value: unknown) =>
  String(value ?? '')
    .split(' ')[0]!
    .toLowerCase()

/** Longer code is left plain, so that typing in it stays quick. */
const MAX_COLOURED = 20_000

interface Piece {
  from: number
  to: number
  class: string
}
// A block of code is a new node only when it changes, so the rest are not read again.
const known = new WeakMap<Node, Piece[]>()

function piecesOf(node: Node): Piece[] {
  const found = known.get(node)
  if (found) return found
  const pieces: Piece[] = []
  const language = languageOf(node.attrs.language)
  if (lowlight.registered(language) && node.textContent.length <= MAX_COLOURED) {
    let at = 0
    const read = (part: ReturnType<typeof lowlight.highlight>['children'][number]) => {
      if (part.type === 'text') at += part.value.length
      if (part.type !== 'element') return
      const from = at
      part.children.forEach((child) => read(child as typeof part))
      const names = part.properties.className
      pieces.push({ from, to: at, class: Array.isArray(names) ? names.join(' ') : '' })
    }
    lowlight.highlight(language, node.textContent).children.forEach(read)
  }
  known.set(node, pieces)
  return pieces
}

function colour(doc: Node) {
  const all: Decoration[] = []
  doc.descendants((node, position) => {
    if (node.type.name !== 'codeBlock') return
    for (const piece of piecesOf(node)) {
      const start = position + 1
      all.push(Decoration.inline(start + piece.from, start + piece.to, { class: piece.class }))
    }
    return false
  })
  return DecorationSet.create(doc, all)
}

/** Colours the words in blocks of code. They are only drawn that way, and not saved. */
export const CodeColours = Extension.create({
  name: 'codeColours',
  addProseMirrorPlugins() {
    const key = new PluginKey<DecorationSet>('codeColours')
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: (_config, { doc }) => colour(doc),
          apply: (transaction, before) =>
            transaction.docChanged ? colour(transaction.doc) : before,
        },
        props: { decorations: (state) => key.getState(state) },
      }),
    ]
  },
})
