import { z } from 'zod'
import { defineModule } from '../../worker/modules.js'

const text = (title: string, max: number) => z.string().trim().max(max).meta({ title })

export default defineModule({
  name: 'deck',
  title: 'Deck widgets',
  widgets: [
    {
      type: 'text',
      title: 'Text',
      description: 'Plain text, such as a reminder, a quote or a summary.',
      size: { w: 4, h: 3 },
      settings: z.strictObject({ text: text('Text', 4000).min(1) }),
      label: ({ text }) => String(text),
    },
    {
      type: 'number',
      title: 'Number',
      description:
        'One large number with an optional unit and caption, such as a total or a score.',
      size: { w: 3, h: 3 },
      settings: z.strictObject({
        value: z.number().meta({ title: 'Number' }),
        unit: text('Unit', 20).default('').describe('Shown after the number.'),
        caption: text('Caption', 200).default('').describe('Shown below the number.'),
      }),
      label: ({ value, unit }) => `${value} ${unit}`,
    },
    {
      type: 'list',
      title: 'List',
      description:
        'A short list. As a checklist, its items can be ticked on the dashboard. To change items, send the whole list.',
      size: { w: 4, h: 4 },
      settings: z.strictObject({
        checklist: z.boolean().default(false).meta({ title: 'Show tick boxes' }),
        items: z
          .array(
            z.strictObject({
              text: text('Item', 200).min(1),
              done: z.boolean().default(false).meta({ title: 'Done' }),
            }),
          )
          .max(100)
          .default([])
          .meta({ title: 'Items' }),
      }),
      label: ({ items }) => `List of ${(items as unknown[]).length}`,
    },
    {
      type: 'link',
      title: 'Link',
      description: 'A link to a web page, opened in a new tab.',
      size: { w: 3, h: 2 },
      settings: z.strictObject({
        label: text('Name', 100).min(1),
        url: z
          .url({
            protocol: /^https?$/,
            error: 'Enter a full web address that starts with https://',
          })
          .max(2000)
          .meta({ title: 'Address' }),
        description: text('Description', 200).default(''),
      }),
      label: ({ label }) => String(label),
    },
  ],
})
