# Release 0: spike

Goal: prove agent sign-in and one-click deploy before building any module.

## Build

- One Worker serving a placeholder React page and a streamable HTTP MCP endpoint
- D1 with one table and a migration run by the `deploy` script
- A small command layer with three MCP tools (suggested): `deck_overview` (read),
  `notes_add` (write), `activity_list` (read), with the write visible on the page
- Access JWT verification, fail-closed setup screen
- README with a Deploy to Cloudflare button and manual Access steps

## Done when

- [ ] Claude connects with OAuth, reads and writes
- [ ] Muse connects, reads and writes
- [ ] Microsoft 365 Copilot (declarative agent, MCP plugin) connects, reads and writes
- [ ] An unauthenticated request to any data or MCP route gets no data
- [ ] A push to main deploys
- [ ] A clean Cloudflare account deploys from the button; record the time taken
- [ ] Findings written to `docs/spike-results.md`, with an auth decision:
      Access Managed OAuth, or an OAuth provider inside the Worker

If a client cannot be tested, record it as untested. Do not mark it passed.
Note that the button test needs the repo to be public.

## Not in Release 0

Modules, dashboard grid, theme editor, R2 uploads, calendar feeds.
