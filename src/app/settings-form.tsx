import { useId } from 'react'
import type { FieldSchema } from './api.js'
import { MarkdownInput } from './markdown-input.js'
import { useCommand } from './deck.js'
import { settingEditors } from './modules.js'

type Values = Record<string, unknown>

const LONG_TEXT = 200
const INPUT_TYPES: Record<string, string> = { uri: 'url', date: 'date', time: 'time' }

export function initialValue(schema: FieldSchema): unknown {
  if (schema.default !== undefined) return schema.default
  if (schema.properties) {
    return Object.fromEntries(
      Object.entries(schema.properties).map(([name, field]) => [name, initialValue(field)]),
    )
  }
  if (schema.type === 'array') return []
  if (schema.type === 'boolean') return false
  // An empty number box holds an empty string until the owner types in it.
  return schema.enum?.[0] ?? ''
}

/** The fields for a settings schema. The Worker checks the values, so this only guides. */
export function SettingsFields({
  schema,
  values,
  onChange,
}: {
  schema: FieldSchema
  values: Values
  onChange: (values: Values) => void
}) {
  return Object.entries(schema.properties ?? {}).map(([name, field]) => (
    <Field
      key={name}
      schema={field}
      label={field.title ?? name}
      required={field.default === undefined}
      value={values[name] ?? initialValue(field)}
      onChange={(value) => onChange({ ...values, [name]: value })}
    />
  ))
}

interface FieldProps {
  schema: FieldSchema
  label: string
  required: boolean
  value: unknown
  onChange: (value: unknown) => void
}

function Field(props: FieldProps) {
  const { schema, label, required, value, onChange } = props
  const id = useId()
  if (schema.type === 'array') return <ArrayField {...props} />
  if (schema.type === 'boolean') {
    return (
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          className="deck-checkbox"
          checked={value === true}
          onChange={(event) => onChange(event.target.checked)}
        />
        {label}
      </label>
    )
  }

  const common = {
    id,
    required,
    className: 'pds-input',
    'aria-describedby': schema.description ? `${id}-hint` : undefined,
  }
  const Editor = schema.editor === undefined ? undefined : settingEditors[schema.editor]
  const text = { ...common, value: String(value), minLength: schema.minLength }
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="pds-label">
        {label}
      </label>
      {schema.editor === 'markdown' ? (
        <MarkdownInput
          id={id}
          value={String(value)}
          onChange={onChange}
          maxLength={schema.maxLength ?? Infinity}
          required={required}
          describedBy={common['aria-describedby']}
        />
      ) : Editor ? (
        <Editor id={id} value={String(value)} onChange={onChange} required={required} />
      ) : schema.optionsFrom ? (
        <OptionsField
          {...common}
          from={schema.optionsFrom}
          value={String(value)}
          onChange={onChange}
          allowNone={schema.default === ''}
        />
      ) : schema.enum ? (
        <select
          {...common}
          value={String(value)}
          onChange={(event) => onChange(event.target.value)}
        >
          {schema.enum.map((option) => (
            <option key={option} value={option}>
              {schema.labels?.[option] ?? option}
            </option>
          ))}
        </select>
      ) : schema.type === 'number' || schema.type === 'integer' ? (
        <input
          {...common}
          type="number"
          step={schema.type === 'integer' ? 1 : 'any'}
          min={schema.minimum}
          max={schema.maximum}
          value={String(value)}
          onChange={(event) =>
            onChange(event.target.value === '' ? '' : Number(event.target.value))
          }
        />
      ) : (schema.maxLength ?? 0) > LONG_TEXT && schema.format !== 'uri' ? (
        <textarea
          {...text}
          className="pds-input pds-textarea"
          rows={5}
          maxLength={schema.maxLength}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          {...text}
          type={INPUT_TYPES[schema.format ?? ''] ?? 'text'}
          placeholder={schema.format === 'uri' ? 'https://' : undefined}
          maxLength={schema.maxLength}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {schema.description && (
        <p id={`${id}-hint`} className="pds-hint">
          {schema.description}
        </p>
      )}
    </div>
  )
}

/** A choice of things in the deck, such as a task category. */
function OptionsField({
  from,
  value,
  onChange,
  allowNone,
  ...select
}: {
  from: { command: string; list: string }
  value: string
  onChange: (value: string) => void
  allowNone: boolean
  id: string
  required: boolean
  className: string
}) {
  const { data, error } = useCommand<Record<string, unknown>>(from.command)
  const options = (data?.[from.list] ?? []) as { id: string; name: string }[]
  return (
    <select {...select} value={value} onChange={(event) => onChange(event.target.value)}>
      {allowNone ? (
        <option value="">All</option>
      ) : (
        value === '' && <option value="">Choose…</option>
      )}
      {value !== '' && !options.some(({ id }) => id === value) && (
        // Some are known by their name, and that says more than an id.
        <option value={value}>
          {!data ? (error ?? 'Loading…') : /^[\da-f-]{36}$/.test(value) ? 'Deleted' : value}
        </option>
      )}
      {options.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  )
}

function ArrayField({ schema, label, value, onChange }: FieldProps) {
  const items = value as Values[]
  const itemSchema = schema.items ?? {}
  return (
    <fieldset className="grid gap-3">
      <legend className="pds-label mb-2">{label}</legend>
      {items.map((item, index) => (
        <div key={index} className="deck-panel grid gap-3">
          <SettingsFields
            schema={itemSchema}
            values={item}
            onChange={(changed) => onChange(items.with(index, changed))}
          />
          <button
            type="button"
            className="pds-button pds-button-sm justify-self-start"
            aria-label={`Remove item ${index + 1}`}
            onClick={() => onChange(items.toSpliced(index, 1))}
          >
            Remove
          </button>
        </div>
      ))}
      <button
        type="button"
        className="pds-button pds-button-sm pds-button-outline justify-self-start"
        disabled={items.length >= (schema.maxItems ?? Infinity)}
        onClick={() => onChange([...items, initialValue(itemSchema)])}
      >
        Add item
      </button>
    </fieldset>
  )
}
