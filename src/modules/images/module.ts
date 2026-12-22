import { z } from 'zod'
import { anyRecord, defineModule } from '../../worker/modules.js'
import { IMAGE, imageEdit, imagesList } from './commands.js'

export default defineModule({
  name: 'images',
  title: 'Images',
  recordTypes: [anyRecord(IMAGE)],
  commands: [imagesList, imageEdit],
  widgets: [
    {
      type: 'image',
      title: 'Image',
      description:
        'A picture kept on the deck, with an optional caption. The image setting is an id from images_list: add the picture with image_edit first. For a picture of the day, add a new one each day and change this widget’s image and caption.',
      size: { w: 4, h: 5 },
      settings: z.strictObject({
        image: z.string().min(1).max(100).meta({ title: 'Image', editor: 'image' }),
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
      label: () => 'Image',
    },
  ],
})
