import { useEffect, useId, useRef, type ReactNode } from 'react'

/** A modal that is open while it is on the page. Its content closes it by calling `close`. */
export function Dialog({
  title,
  side = false,
  onClose,
  children,
}: {
  title: string
  side?: boolean
  onClose: () => void
  children: (close: () => void) => ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  // Closing through the element returns keyboard focus to where it was.
  const close = () => dialog.current?.close()

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      className={side ? 'deck-dialog deck-dialog-side' : 'deck-dialog'}
      aria-labelledby={titleId}
      onClose={(event) => {
        if (event.target === dialog.current) onClose()
      }}
    >
      <div className="grid gap-6 p-6">
        <header className="flex items-center justify-between gap-4">
          <h2 id={titleId} className="pds-dialog-title">
            {title}
          </h2>
          <button type="button" className="pds-button pds-button-sm" onClick={close}>
            Close
          </button>
        </header>
        {children(close)}
      </div>
    </dialog>
  )
}
