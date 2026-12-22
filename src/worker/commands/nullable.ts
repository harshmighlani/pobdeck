import { z } from 'zod'

/**
 * A value that can be null for none. Some agents send an empty string or the word null instead,
 * so those count as null too. The schema that agents see is unchanged.
 */
export const orNull = <Schema extends z.ZodType>(schema: Schema) =>
  z.preprocess((value) => (value === '' || value === 'null' ? null : value), schema.nullable())
