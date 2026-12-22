import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles/app.css'
import { startLook } from './appearance.js'

export function mount(page: ReactNode) {
  startLook()
  createRoot(document.getElementById('root')!).render(<StrictMode>{page}</StrictMode>)
}
