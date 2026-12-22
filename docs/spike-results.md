# Release 0: spike results

In progress. Last updated 22 December 2026.

## Sign-in decision

**Provisional: use Access Managed OAuth**, with `/mcp` kept behind Access. It works with a standard MCP client. Confirm it with Claude, Copilot and Muse before making this final.

## Clients

| Client | Sign-in | Read | Write | Renews its token | Name in the log |
| --- | --- | --- | --- | --- | --- |
| Test script (MCP SDK 2.4.0) | Passed | Passed | Passed | Passed | Client name and version |
| Claude (custom connector, used from the desktop app's Code tab) | Passed | Passed | Passed | Untested | `claude-code` and version |
| Microsoft 365 Copilot (Copilot Chat, work account, added by hand) | Passed | Passed | Passed, but saved twice once | Untested | `Sydney 1.0.0` |
| Muse | Untested | Untested | Untested | Untested | |

Claude's name in the log depends on which Claude app is used. Chat on the web and mobile has not been checked.

**Copilot saved its first note twice.** It made two separate `notes_add` calls 2.3 seconds apart, with the same text. The log does not show whether it retried or chose to call the tool twice. A second try saved one note. No guard has been added; add one if it happens again.

Reads are not logged. Copilot's read is confirmed from its reply, which described the existing notes.

Repeat the script test with `npm run try:mcp:live -- https://your-deck.example.com`.

## Access

- Per-Worker Access and Managed OAuth work together on a `workers.dev` address. No custom domain is needed. Cloudflare's docs do not say this.
- Access answers requests without a sign-in with a 401 and the address of the OAuth details. This covers the page, the API and `/mcp`.
- Version preview addresses are protected too.
- Agents can register themselves. Access accepted the callback addresses for Claude, Copilot declarative agents and localhost, and refused one that was not on the list.
- Access tokens last 15 minutes. A refresh token is issued, and renewing with it worked.
- The Worker received a valid Access token for both browser and agent requests, with the owner's email in it.

## Deployment

- A push to main builds and deploys through Workers Builds.
- Cloudflare's docs do not list D1 edit among the permissions of the token that Workers Builds creates, so the README says to add it. Not yet confirmed from a build log that the migration step ran there.
- Untested: the deploy button on a clean account, and the time it takes.
