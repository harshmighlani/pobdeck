import type { AnyExtension } from '@tiptap/core'
import type { Node as Block } from '@tiptap/pm/model'
import type { NodeViewRendererProps } from '@tiptap/react'
import { calloutLook } from '../../shared/callouts.js'

/** Draws a callout, with a button to open and close one that folds. Which it is now is not saved. */
function calloutView({ node, editor }: NodeViewRendererProps) {
  const dom = document.createElement('div')
  dom.className = 'deck-callout'
  const toggle = document.createElement('button')
  toggle.type = 'button'
  toggle.className = 'deck-callout-toggle'
  toggle.contentEditable = 'false'
  const contentDOM = document.createElement('div')
  dom.append(toggle, contentDOM)
  // One that was just added stays open, to be written in.
  let folded = node.attrs.fold === '-' && !editor.isFocused

  function draw({ attrs, firstChild }: Block) {
    const { label, colour } = calloutLook(String(attrs.kind))
    dom.dataset.colour = colour
    dom.toggleAttribute('data-untitled', firstChild?.content.size === 0)
    dom.style.setProperty('--deck-callout-label', JSON.stringify(label))
    toggle.hidden = !attrs.fold
    const isShut = folded && Boolean(attrs.fold)
    dom.toggleAttribute('data-folded', isShut)
    toggle.setAttribute('aria-expanded', String(!isShut))
    toggle.setAttribute('aria-label', `${firstChild?.textContent || label}: show or hide`)
  }
  let current = node
  toggle.addEventListener('click', () => {
    folded = !folded
    draw(current)
  })
  draw(node)
  return {
    dom,
    contentDOM,
    update(next: Block) {
      if (next.type !== node.type) return false
      current = next
      draw(next)
      return true
    },
    // Opening and closing changes the page but not the note.
    ignoreMutation: (mutation: { type: string; target: Node }) =>
      mutation.type !== 'selection' && !contentDOM.contains(mutation.target),
    stopEvent: (event: Event) => toggle.contains(event.target as Node),
  }
}

/** The same extensions, with what needs a page to draw. */
export const withViews = (extensions: AnyExtension[]) =>
  extensions.map((extension) =>
    extension.name === 'callout'
      ? extension.extend({ addNodeView: () => calloutView as never })
      : extension,
  )
