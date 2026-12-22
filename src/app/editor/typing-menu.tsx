import type { Editor } from '@tiptap/react'
import { Fragment, useEffect, useId, useRef, useState } from 'react'
import { placeBeside } from '../menu.js'
import type { MenuChoice, MenuListener, OpenMenu } from './slash.js'

/** What typing / or [[ offers. */
export function TypingMenu({
  menu,
  listener,
  editor,
}: {
  menu: OpenMenu
  listener: MenuListener
  editor: Editor
}) {
  const id = useId()
  const list = useRef<HTMLUListElement>(null)
  const [index, setIndex] = useState(0)
  const { items } = menu
  const choose = (item: MenuChoice | undefined) => item && menu.command(item)

  useEffect(() => {
    listener.handleKey = (event) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
      if (step) setIndex((index + step + items.length) % items.length)
      else if (event.key === 'Enter' || event.key === 'Tab') choose(items[index])
      else return false
      return true
    }
    return () => {
      listener.handleKey = () => false
    }
  })

  // The top layer keeps it from being cut off by the widget or dialog around the editor.
  useEffect(() => {
    const element = list.current!
    if (!element.matches(':popover-open')) element.showPopover()
    const at = menu.clientRect?.()
    if (at) placeBeside(element, at)
  }, [menu])

  // The keyboard stays in the text, so this says which choice is current.
  useEffect(() => {
    const text = editor.view.dom
    text.setAttribute('aria-controls', id)
    text.setAttribute('aria-activedescendant', `${id}-${index}`)
    document.getElementById(`${id}-${index}`)?.scrollIntoView({ block: 'nearest' })
    return () => {
      text.removeAttribute('aria-controls')
      text.removeAttribute('aria-activedescendant')
    }
  }, [editor, id, index])

  return (
    <ul ref={list} id={id} popover="manual" role="listbox" aria-label="Add" className="deck-slash">
      {items.map((item, at) => (
        <Fragment key={`${item.group}:${item.label}:${at}`}>
          {item.group && item.group !== items[at - 1]?.group && (
            <li role="presentation" className="deck-menu-group">
              {item.group}
            </li>
          )}
          <li
            id={`${id}-${at}`}
            role="option"
            className="deck-slash-item"
            aria-selected={at === index}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => choose(item)}
          >
            <item.icon aria-hidden="true" />
            <span>{item.label}</span>
            {item.hint && <span className="pds-hint">{item.hint}</span>}
          </li>
        </Fragment>
      ))}
    </ul>
  )
}
