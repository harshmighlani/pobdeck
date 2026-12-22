/**
 * The address to show in a frame. Sharing links for YouTube and Vimeo refuse to load in one, so
 * they become their player's address.
 */
export function embedAddress(address: string): string {
  const url = new URL(address)
  const host = url.hostname.replace(/^(www|m)\./, '')
  const [first, second] = url.pathname.split('/').filter(Boolean)
  let video: string | null | undefined
  if (host === 'youtu.be') video = first
  else if (host === 'youtube.com') {
    if (first === 'watch') video = url.searchParams.get('v')
    else if (first === 'shorts' || first === 'live' || first === 'embed') video = second
  }
  if (video && /^[\w-]+$/.test(video)) return `https://www.youtube-nocookie.com/embed/${video}`
  if (host === 'vimeo.com' && first && /^\d+$/.test(first)) {
    // Unlisted videos have a second part, which the player needs too.
    const hash = second && /^\w+$/.test(second) ? `?h=${second}` : ''
    return `https://player.vimeo.com/video/${first}${hash}`
  }
  return url.href
}
