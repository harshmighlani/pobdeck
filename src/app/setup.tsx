import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { SettingState, SetupStatus, SignInState } from '../shared/setup.js'
import { mount } from './mount.js'

const Code = ({ children }: { children: string }) => <code className="font-mono">{children}</code>

const SETTING: Record<SettingState, (looksLike: ReactNode) => ReactNode> = {
  ok: () => 'Set, and in the right format.',
  missing: () => 'Not set yet.',
  malformed: (looksLike) => <>Set, but not in the right format. {looksLike}</>,
}

const SIGN_IN: Record<SignInState, ReactNode> = {
  ok: 'You are signed in and the deck is ready.',
  missing:
    'This page was not opened through Access. Check that the Access application covers this exact address, then open it in a private window. You should be asked to sign in.',
  unchecked: 'You came through Access. The deck can check your sign-in once both secrets are set.',
  wrong_audience: (
    <>
      You signed in, but <Code>ACCESS_AUD</Code> belongs to a different Access application. Copy the
      Audience tag from the one that protects this address.
    </>
  ),
  wrong_team: (
    <>
      You signed in, but <Code>ACCESS_TEAM_DOMAIN</Code> is a different team’s. Copy the team domain
      from Zero Trust, under Settings.
    </>
  ),
  expired: 'Your sign-in has run out. Reload this page to sign in again.',
  invalid:
    'The sign-in could not be verified, or has no email address. Sign out of Access, then reload this page.',
  unavailable: (
    <>
      The deck could not load your team’s signing keys. Check the spelling of{' '}
      <Code>ACCESS_TEAM_DOMAIN</Code>. If it is right, try again in a few minutes.
    </>
  ),
}

function Check({ done, name, children }: { done: boolean; name: string; children: ReactNode }) {
  return (
    <li className="grid gap-1">
      <span className="deck-label" data-colour={done ? 'green' : 'amber'}>
        <strong>{name}</strong>
        <span className="sr-only">{done ? ' (done)' : ' (needs attention)'}</span>
      </span>
      <span>{children}</span>
    </li>
  )
}

function SetupGuide() {
  const [status, setStatus] = useState<SetupStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const check = useCallback(async () => {
    setBusy(true)
    try {
      const response = await fetch('/setup/status')
      if (!response.ok) throw new Error()
      setStatus((await response.json()) as SetupStatus)
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }, [])
  useEffect(() => void check(), [check])

  const ready = status?.signIn === 'ok'
  return (
    <main className="mx-auto grid max-w-2xl gap-8 p-4 sm:p-8">
      <header>
        <h1 className="deck-page-title">Set up your deck</h1>
        <p className="mt-4">
          This deck is locked until Cloudflare Access protects it and it can check your sign-in. It
          shows no data until then.
        </p>
      </header>

      <section className="pds-card pds-card-lg grid gap-4" aria-busy={busy}>
        <h2 className="pds-card-title">Where you are</h2>
        {status && (
          <div role="status">
            <ul className="grid gap-4">
              <Check done={status.teamDomain === 'ok'} name="Team domain">
                {SETTING[status.teamDomain](
                  <>
                    It should look like <Code>your-team.cloudflareaccess.com</Code>.
                  </>,
                )}
              </Check>
              <Check done={status.audience === 'ok'} name="Audience tag">
                {SETTING[status.audience]('It should be 64 letters and numbers.')}
              </Check>
              <Check done={ready || status.signIn === 'unchecked'} name="Sign-in">
                {SIGN_IN[status.signIn]}
              </Check>
            </ul>
          </div>
        )}
        {failed && (
          <p className="pds-alert pds-tone-destructive" role="alert">
            The deck did not answer. Reload this page, and sign in if you are asked to.
          </p>
        )}
        {ready ? (
          <a className="pds-button pds-button-primary justify-self-start" href="/">
            Open your deck
          </a>
        ) : (
          <button
            type="button"
            className="pds-button pds-button-outline justify-self-start"
            disabled={busy}
            onClick={() => void check()}
          >
            {busy ? 'Checking…' : 'Check again'}
          </button>
        )}
      </section>

      <section className="pds-card pds-card-lg grid gap-4">
        <h2 className="pds-card-title">Steps</h2>
        <ol className="grid list-decimal gap-4 pl-6">
          <li>
            In the Cloudflare dashboard, open this Worker’s <strong>Access</strong> tab. Choose{' '}
            <strong>Protect this Worker behind Access</strong> and <strong>All traffic</strong>,
            with <strong>Cloudflare account</strong> as the policy, so that only members of your
            account can sign in. Do not allow a shared email domain such as gmail.com.
          </li>
          <li>
            In <strong>Zero Trust</strong>, open <strong>Access controls</strong>, then{' '}
            <strong>Applications</strong>, and edit the new application. Under{' '}
            <strong>Advanced settings</strong>, turn on <strong>Managed OAuth</strong> so that
            agents can sign in, and add the redirect addresses of the agents you use. The README
            lists them.
          </li>
          <li>
            Back on the Worker, open <strong>Settings</strong>, then{' '}
            <strong>Variables and Secrets</strong>. Add two secrets: <Code>ACCESS_TEAM_DOMAIN</Code>
            , such as <Code>your-team.cloudflareaccess.com</Code>, and <Code>ACCESS_AUD</Code>, the
            Audience (AUD) tag. The team domain is shown on the main{' '}
            <strong>Workers & Pages</strong> page. The tag is on the{' '}
            <strong>Additional settings</strong> tab of the Access application.
          </li>
          <li>Reload this page and sign in.</li>
        </ol>
      </section>
    </main>
  )
}

mount(<SetupGuide />)
