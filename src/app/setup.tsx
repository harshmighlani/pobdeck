import { mount } from './mount.js'

function SetupGuide() {
  return (
    <main className="mx-auto grid max-w-2xl gap-8 p-4 sm:p-8">
      <header>
        <h1 className="deck-page-title">Set up your deck</h1>
        <p className="mt-4">
          This deck is locked until Cloudflare Access protects it. It serves no data until then.
        </p>
      </header>
      <ol className="pds-card pds-card-lg grid list-decimal gap-4 pl-12">
        <li>
          In the Cloudflare dashboard, open Zero Trust and create an Access application for this
          deck’s address. Allow only yourself.
        </li>
        <li>
          In the application’s advanced settings, turn on Managed OAuth so that agents can sign in.
        </li>
        <li>
          Add two secrets to this Worker: <code className="font-mono">ACCESS_TEAM_DOMAIN</code>,
          such as <code className="font-mono">your-team.cloudflareaccess.com</code>, and{' '}
          <code className="font-mono">ACCESS_AUD</code>, the application’s Audience tag.
        </li>
        <li>Reload this page and sign in.</li>
      </ol>
      <p className="pds-hint">
        Still seeing this page? One of the two secrets is missing or is not in the expected format.
      </p>
    </main>
  )
}

mount(<SetupGuide />)
