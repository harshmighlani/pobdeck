import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles/app.css'

/** Follows the device's light or dark setting. Release 1 adds an owner preference. */
function followColourScheme() {
  const dark = window.matchMedia('(prefers-color-scheme: dark)')
  const apply = () => document.documentElement.classList.toggle('dark', dark.matches)
  dark.addEventListener('change', apply)
  apply()
}

export function mount(page: ReactNode) {
  followColourScheme()
  createRoot(document.getElementById('root')!).render(<StrictMode>{page}</StrictMode>)
}
