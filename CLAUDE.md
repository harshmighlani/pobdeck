# POBdeck

Open-source, self-hosted life dashboard. The owner edits it in the browser; AI agents
edit it over MCP. One owner per deployment. Full spec: `docs/PRD.md`.
Decisions, test results and what is still open: `docs/design.md`. Adding to it: `docs/modules.md`.

## Stack

Vite, React, Tailwind, TypeScript (suggested), Cloudflare Workers, D1, R2,
Cloudflare Access. Hosted on GitHub; Cloudflare Workers Builds deploys on push.

## Rules

- One command layer. UI API and MCP tools call the same validated operations.
  A feature is not done until an agent can use it.
- Configuration is data: layouts, themes, categories and settings live in D1.
- Every write is logged with its actor, versioned and reversible. Deletes go to trash.
- Modules are self-contained folders: migrations, settings schema, commands,
  MCP tools, screens, widgets.
- Fail closed. Without valid Access configuration, serve only the setup guide.
  Verify the Access JWT (signature, issuer, audience) on every data and MCP request.
  Any local-dev bypass must be impossible to enable in a deployed Worker.
- Agent-authored HTML runs only in a sandboxed iframe: no same-origin, no network.
- This is a public repo: no account ids, resource ids, secrets or personal data.
- Migrations only move forward.
- Style through design tokens only; no hard-coded colours, type or radii.

## Working

- Check Cloudflare, MCP and client behaviour against current docs before relying on it.
- Ask before creating paid resources, making the repo public or changing Access policy.
- Test the command layer and MCP tools. Keep the README accurate.
