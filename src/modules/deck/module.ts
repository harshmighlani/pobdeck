import { z } from 'zod'
import { MARKDOWN } from '../../shared/markdown.js'
import { LABEL_COLOURS } from '../../shared/colours.js'
import { isPageIcon, MAX_PAGE_ICON, PAGE_ICON } from '../../shared/page-icons.js'
import { defineModule } from '../../worker/modules.js'

const text = (title: string, max: number) => z.string().trim().max(max).meta({ title })

const labelColour = z
  .enum(LABEL_COLOURS)
  .default('blue')
  .meta({
    title: 'Colour',
    labels: {
      grey: 'Grey',
      blue: 'Blue',
      green: 'Green',
      amber: 'Amber',
      red: 'Red',
      teal: 'Teal',
      violet: 'Violet',
      pink: 'Pink',
    },
  })

export default defineModule({
  name: 'deck',
  title: 'Deck widgets',
  widgets: [
    {
      type: 'text',
      title: 'Text',
      description: `Text, such as a reminder, a quote or a summary. ${MARKDOWN}`,
      size: { w: 4, h: 3 },
      settings: z.strictObject({
        text: z.string().trim().min(1).max(4000).meta({ title: 'Text', editor: 'markdown' }),
      }),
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
        caption: text('Caption', 200).default('').describe('Shown above the number.'),
      }),
      label: ({ value, unit }) => `${value} ${unit}`,
    },
    {
      type: 'list',
      title: 'List',
      description:
        'A short list. Bold, italic, links and code work in its items, in Markdown. As a checklist, its items can be ticked on the dashboard. To change items, send the whole list.',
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
    {
      type: 'chart',
      title: 'Chart',
      description:
        'A chart of one set of numbers. Use bar to compare things, and line for change over time, with points in time order. To change points, send the whole list.',
      size: { w: 6, h: 4 },
      fills: true,
      settings: z.strictObject({
        kind: z.enum(['bar', 'line']).default('bar').meta({ title: 'Kind' }),
        unit: text('Unit', 20).default('').describe('Shown after each number.'),
        points: z
          .array(
            z.strictObject({
              label: text('Label', 100).min(1),
              value: z.number().meta({ title: 'Number' }),
            }),
          )
          .max(200)
          .default([])
          .meta({ title: 'Points' }),
      }),
      label: ({ kind, points }) => `${kind} chart of ${(points as unknown[]).length}`,
    },
    {
      type: 'link_tiles',
      title: 'Link tiles',
      description:
        'Several links as tiles, each with an icon and a short name. Use it for the sites and pages the owner opens most.',
      size: { w: 4, h: 4 },
      settings: z.strictObject({
        links: z
          .array(
            z.strictObject({
              label: text('Name', 60).min(1),
              url: z
                .string()
                .max(2000)
                .regex(
                  /^(https?:\/\/\S+|#[\w/-]+)$/,
                  'Enter a full web address, or a page of the deck such as #/notes.',
                )
                .meta({ title: 'Address' }),
              icon: z
                .string()
                .max(MAX_PAGE_ICON)
                .refine(isPageIcon, 'Use one emoji or the name of a built-in icon.')
                .default('link')
                .describe(PAGE_ICON)
                .meta({ title: 'Icon', editor: 'icon' }),
              colour: labelColour,
            }),
          )
          .max(40)
          .default([])
          .meta({ title: 'Links' }),
      }),
      label: ({ links }) => `${(links as unknown[]).length} links`,
    },
    {
      type: 'embed',
      title: 'Embed',
      description:
        'Another web page, such as a video, map or shared document, shown inside the widget. YouTube and Vimeo links work as they are. Many sites refuse to be shown this way: use the address from their embed or share option, or a link widget instead.',
      size: { w: 6, h: 5 },
      fills: true,
      settings: z.strictObject({
        url: z
          .url({
            protocol: /^https$/,
            error: 'Enter a full web address that starts with https://',
          })
          .max(2000)
          .meta({ title: 'Address' }),
      }),
      label: ({ url }) => new URL(String(url)).host,
    },
    {
      type: 'html',
      title: 'Custom HTML',
      description:
        'Your own HTML, CSS and JavaScript, for anything the other widgets cannot show. It runs in a sandbox with no network, storage, links, forms or access to the deck, so put everything inline, including data and images as data: addresses. It fills the widget and scrolls if it is taller. Match the deck’s theme with the CSS variables --deck-text, --deck-secondary-text, --deck-surface, --deck-panel, --deck-primary, --deck-primary-text and --deck-border.',
      size: { w: 6, h: 5 },
      fills: true,
      settings: z.strictObject({ html: text('HTML', 20_000).min(1) }),
      label: () => 'Custom HTML',
    },
    {
      type: 'agenda',
      title: 'Agenda',
      description:
        'Events by date and time, each day with a date tile, and today picked out. Use it for a calendar, deliveries or anything with a date. Past days are hidden, so it stays right until you next update it. To change events, send the whole list. Use one colour for each calendar or kind of event, and teal, violet and pink first.',
      size: { w: 4, h: 6 },
      settings: z.strictObject({
        show: z
          .enum(['all', 'today', 'later'])
          .default('all')
          .meta({
            title: 'Show',
            labels: { all: 'Today and later', today: 'Today only', later: 'Later only' },
          }),
        events: z
          .array(
            z.strictObject({
              title: text('Title', 200).min(1),
              date: z.iso.date('Use a date like 2026-12-31.').meta({ title: 'Date' }),
              time: z
                .string()
                .regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/, 'Use a 24-hour time like 14:30.')
                .default('')
                .describe('24-hour, such as 14:30. Empty for all day.')
                .meta({ title: 'Time', format: 'time' }),
              note: text('Note', 200).default('').describe('Such as the calendar or place.'),
              colour: labelColour,
            }),
          )
          .max(100)
          .default([])
          .meta({ title: 'Events' }),
      }),
      label: ({ events }) => `Agenda of ${(events as unknown[]).length}`,
    },
  ],
})
