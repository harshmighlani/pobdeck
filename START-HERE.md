# POBdeck handover

This is how the project began, kept for the record. To run or deploy the deck, see the [README](README.md).
The release and research documents named below were retired once they were finished, and are in the Git history.

1. Unzip into an empty folder for the new repo (`pobdeck`), so `CLAUDE.md` sits at its root.
2. Open Claude Code in that folder.
3. Paste the prompt below.

## Kickoff prompt

> Read CLAUDE.md, docs/PRD.md, docs/release-0.md and docs/research-notes.md.
> We are building Release 0 only. First, ask me where my design system with the
> 'fun' style lives, and check which tools you have (gh, wrangler, Cloudflare
> login). Then give me a short plan for Release 0, including anything in the docs
> you think is wrong or out of date, and wait for my go-ahead before writing code.

## Have ready

- The design system repo or folder
- A Cloudflare account with Zero Trust (Access) enabled, and `wrangler login` done
- `gh auth login` done
- A domain on Cloudflare if you want one (workers.dev is fine for the spike)
- Access to Claude, Muse and a Microsoft 365 Copilot tenant for connection tests
