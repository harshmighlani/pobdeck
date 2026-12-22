import { lazy, Suspense, type ReactNode } from 'react'
import { TOO_NESTED } from '../shared/markdown-tree.js'
import type { RichTextProps } from './editor/rich-text.js'
import { MarkdownInput } from './markdown-input.js'

const PlainInput = ({
  outside = 0,
  onChange,
  seamless,
  handle: _,
  from: _from,
  ...props
}: RichTextProps) => (
  <MarkdownInput
    {...props}
    onChange={(value) => void onChange(value, outside)}
    rows={seamless ? 20 : 8}
  />
)

// If it cannot be downloaded, such as just after an update, notes can still be written.
const RichText = lazy(() =>
  import('./editor/rich-text.js').catch((error) => {
    console.error('The editor did not load', error)
    return { default: PlainInput }
  }),
)

/** A box for writing formatted text, saved as Markdown. */
export function RichTextInput({
  whileLoading = <p className="pds-hint">Opening the editor…</p>,
  ...props
}: RichTextProps & {
  whileLoading?: ReactNode
}) {
  if (TOO_NESTED.test(props.value)) return <PlainInput {...props} />
  return (
    <Suspense fallback={whileLoading}>
      <RichText {...props} />
    </Suspense>
  )
}
