/**
 * The id of one of the deck's own pictures, or null for any other address. A picture from another
 * site would tell that site each time the note is read, so those are shown as links.
 */
export const pictureId = (url: string) =>
  url.match(/^\/files\/images\/([\w-]{1,100})$/)?.[1] ?? null
export const pictureAddress = (id: string) => `/files/images/${id}`
