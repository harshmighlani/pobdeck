import { builtFiles } from '../shared/built-files.js'

// Read before the app adds anything of its own. Empty on the dev server, which reloads by itself.
const running = builtFiles(document.documentElement.outerHTML)

/** The files of the version on the server, if it is not the one this page is running. */
export async function findNewVersion(): Promise<string | null> {
  if (!running) return null
  try {
    const response = await fetch('/', { cache: 'no-cache' })
    // Signed out, or part way through a deployment. The next check will do.
    if (!response.ok || response.redirected) return null
    const latest = builtFiles(await response.text())
    return latest && latest !== running ? latest : null
  } catch {
    return null
  }
}
