# POBdeck

An open-source, self-hosted life dashboard. You edit it in the browser, and AI agents edit it over MCP. Each deployment has one owner and runs in their own Cloudflare account, behind Cloudflare Access.

**Status: Release 0, an early spike.** It has a page of notes, an activity log and three MCP tools. It runs locally and deploys to Cloudflare, and a test agent can sign in through Access. Claude, Copilot, Muse and the one-click deploy have not been tested yet. See the [results so far](docs/spike-results.md). See the [build plan](docs/plan.md).

## Run it locally

You need Node 22 or later.

```sh
npm install
npm run dev
```

Open http://localhost:5173. The local server signs you in as a made-up developer, and only answers on local addresses.

To add a note as an agent would, leave the server running and use a second terminal:

```sh
npm run try:mcp -- "Hello from an agent"
```

## MCP tools

| Tool | What it does |
| --- | --- |
| `deck_overview` | Reads the note count and recent notes |
| `notes_add` | Adds a plain-text note |
| `activity_list` | Lists recent changes and who made them |

The endpoint is `/mcp`, using streamable HTTP. The page and the tools call the same commands, defined in `src/worker/commands`.

## Deploy it

```sh
npx wrangler login
npx wrangler d1 create pobdeck
npm run deploy
```

`npm run deploy` builds the app, applies database migrations and deploys. To deploy on every push instead, connect the repo under the Worker's **Settings > Builds**. Leave the build command empty, set the deploy command to `npm run deploy`, and give the build's API token D1 edit permission.

## Access

A deployed deck serves only a setup guide until these two Worker secrets are set:

| Secret | Value |
| --- | --- |
| `ACCESS_TEAM_DOMAIN` | Your Zero Trust team domain, such as `your-team.cloudflareaccess.com` |
| `ACCESS_AUD` | The Audience (AUD) tag of the Access application that protects the deck |

After that, every request must carry an Access token with a valid signature, issuer and audience.

The local sign-in lives in `src/worker/dev.ts`, which only the local server loads. `npm run check:bundle` fails if it reaches a build, and `npm run deploy` runs that check first.

## Checks

```sh
npm run check
```

This checks types, runs the tests, builds the app and scans the build.
