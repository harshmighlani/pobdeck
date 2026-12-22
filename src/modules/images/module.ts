import { z } from 'zod'
import { anyRecord, defineModule } from '../../worker/modules.js'
import { IMAGE, imageEdit, imagesList } from './commands.js'

export default defineModule({
  name: 'images',
  title: 'Pictures',
  recordTypes: [anyRecord(IMAGE)],
  commands: [imagesList, imageEdit],
  widgets: [
    {
      type: 'image',
      title: 'Picture',
      description:
        'A picture kept on the deck, with an optional caption. The image setting is an id from images_list: add the picture with image_edit first. For a picture of the day, add a new one each day and change this widget’s image and caption.',
      size: { w: 4, h: 5 },
      settings: z.strictObject({
        image: z.string().min(1).max(100).meta({ title: 'Picture', editor: 'image' }),
        caption: z.string().max(200).default('').meta({ title: 'Caption' }),
        fit: z
          .enum(['cover', 'contain'])
          .default('cover')
          .meta({
            title: 'Fit',
            labels: {
              cover: 'Fill the space, cropping the edges',
              contain: 'Show the whole picture',
            },
          }),
      }),
      label: () => 'Picture',
    },
    {
      type: 'image_rotation',
      title: 'Picture rotation',
      description:
        'One picture at a time from several, changing each day, hour or minute. Leave images empty to use every picture on the deck, up to the newest 200.',
      size: { w: 4, h: 5 },
      settings: z.strictObject({
        every: z
          .enum(['day', 'hour', 'minute'])
          .default('day')
          .meta({
            title: 'Change',
            labels: { day: 'Every day', hour: 'Every hour', minute: 'Every minute' },
          }),
        images: z
          .array(
            z.strictObject({
              image: z.string().min(1).max(100).meta({ title: 'Picture', editor: 'image' }),
            }),
          )
          .max(50)
          .default([])
          .meta({ title: 'Pictures. Leave empty for all of them' }),
      }),
      label: () => 'Picture rotation',
    },
  ],
})
