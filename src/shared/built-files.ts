/** The built files a page loads. Their names change with what is in them. */
export const builtFiles = (html: string): string =>
  [...new Set(html.match(/\/assets\/[^"'\s>]+/g))].sort().join(' ')
