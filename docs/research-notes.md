# Research notes (checked 21 December 2026; re-verify before relying on them)

## Cloudflare

- Managed OAuth for Access was labelled beta. Its page no longer says so, as of
  18 December 2026. It supports dynamic client registration
  and has an allowed redirect URI list, which each agent's callback must satisfy.
  Clients must support RFC 8707 resource indicators. Access tokens are opaque to the client.
  https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/managed-oauth/
- The Worker should still validate `Cf-Access-Jwt-Assertion`.
  https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/
- Access can be enabled per Worker, covering its domains and previews.
  https://developers.cloudflare.com/workers/configuration/cloudflare-access/
- Deploy button: public github.com/gitlab.com repos only, Workers only; provisions D1
  and R2; run D1 migrations from the `deploy` script using the binding name; no
  account-specific ids in the Wrangler config. Its docs do not mention Access setup.
  https://developers.cloudflare.com/workers/platform/deploy-buttons/
- Bot-blocking settings can break MCP clients after sign-in (third-party report).
  https://oddbit.id/en/articles/cloudflare-block-ai-bots-mcp-server
- Fallback auth: @cloudflare/workers-oauth-provider.

## Clients

- Microsoft 365 Copilot MCP plugins: OAuth 2.0, Entra SSO, dynamic client
  registration or anonymous; API keys not supported.
  https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/plugin-authentication
- Muse: custom connectors over streamable HTTP with OAuth are reported by third
  parties; not confirmed by Meta documentation seen.
  https://www.arcade.dev/blog/connect-meta-muse-mcp-gateway/
- Claude: a community project reports Access Managed OAuth working as a custom connector.
  https://github.com/bytask/github-mcp-worker

## Design system

The 'fun' style is in POB's own `design-system` repo. The deck keeps copies of its tokens
and styles in `src/styles`.
