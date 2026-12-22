import { useSyncExternalStore } from 'react'

function onHashChange(notify: () => void) {
  window.addEventListener('hashchange', notify)
  return () => window.removeEventListener('hashchange', notify)
}

/** The part of the address after `#`, which names the dashboard or page being shown. */
export const useHash = () => useSyncExternalStore(onHashChange, () => window.location.hash.slice(1))

// Matches the width at which dashboard.css changes layout.
const wide = window.matchMedia('(min-width: 48rem)')

function onWidthChange(notify: () => void) {
  wide.addEventListener('change', notify)
  return () => wide.removeEventListener('change', notify)
}

export const useIsPhone = () => useSyncExternalStore(onWidthChange, () => !wide.matches)
