# POBdeck: product requirements

Written 21 December 2026, and last updated 22 December 2026 · Paul O'Brien (POB)

Everything in version 1 is built, unless this says otherwise. [How POBdeck works](design.md) has the decisions made on the way and what is still to be tested.

## Summary

POBdeck is an open-source, self-hosted life dashboard that its owner edits in the browser and AI agents edit over MCP. Each deployment serves one owner, runs in their own Cloudflare account and sits behind Cloudflare Access.

### Goals

- Put calendar, tasks, habits, notes and custom widgets on one screen.
- Let an agent do anything the UI can do, to both content and configuration.
- Let a stranger deploy their own themed copy from one button, without editing code.
- Make a new module an added folder, with no changes to the core.

### Principles

1. **One command layer.** UI and MCP call the same validated operations, so neither can drift ahead.
2. **Configuration is data.** Layouts, themes, categories and module settings live in D1, not in code.
3. **Everything is reversible.** Every change is logged with who made it, and can be undone.
4. **Modules are self-contained.** Each brings its own tables, screens, widgets and MCP tools.

### Not in version 1

- Multiple users, sharing or team workspaces
- Native mobile apps (the web app is responsive and installable)
- A built-in AI chat: agents connect from outside
- Third-party modules installed at runtime

### Success measures (proposed)

| Measure                                    | Target           |
| ------------------------------------------ | ---------------- |
| UI actions also available over MCP         | 100%             |
| Button click to working deck               | Under 10 minutes |
| Dashboard load on a normal connection      | Under 2 seconds  |
| Days POB uses it, first month after launch | 25 of 30         |

## Architecture, access and data

One Worker serves the React app, the web API and the MCP endpoint, so there is a single thing to deploy.

```mermaid
flowchart TD
  B["Browser: React, Vite, Tailwind"] --> A["Cloudflare Access: sign-in for people, OAuth for agents"]
  G["Agents: Claude, Muse, Microsoft 365 Copilot"] --> A
  A --> API["Web API and live updates"]
  A --> MCP["MCP endpoint"]
  API --> C["Command layer: validate, apply, log, undo"]
  MCP --> C
  C --> D1[("D1: content and settings")]
  C --> R2[("R2: images and icons")]
```

R2 is an addition to the usual stack, because image files do not belong in D1.

### Access control

- Cloudflare Access protects every hostname, including preview URLs. It can be [switched on per Worker](https://developers.cloudflare.com/workers/configuration/cloudflare-access/).
- The Worker [verifies the Access token](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) on every request.
- **It fails closed.** Until Access is configured, the deck shows only a setup guide and serves no data.

### Data model

| Area     | Main records                                                        |
| -------- | ------------------------------------------------------------------- |
| Core     | settings, dashboards, widget instances, themes, activity log, trash |
| Tasks    | tasks, categories, boards, columns                                  |
| Habits   | habits, schedules, check-ins                                        |
| Notes    | notes, tags                                                         |
| Tracker  | tracked items                                                       |
| Calendar | events, calendar sources                                            |
| Media    | assets (files in R2)                                                |

Every record carries an id, timestamps, a version number and the actor that last changed it. The version number stops an agent overwriting an edit made since it last read.

### Module contract

Each module is a folder that declares its database migrations, settings schema, commands, MCP tools, screens and widgets. The core discovers modules at build time. Switching one off in settings is not built yet.

## Modules and dashboard widgets

Version 1 ships a dashboard core and seven modules, each editable by hand and over MCP.

| Module           | Version 1 includes                                                                                                                                       | Widgets                                             | Later                      |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | -------------------------- |
| Calendar         | Month, week and agenda views; own events; read-only ICS feeds from Google and Outlook                                                                    | Today, next up, month                               | Two-way sync               |
| Tasks            | List and kanban, categories, custom columns, due dates, priority, subtasks, repeats                                                                      | Due today, one column, counts                       | Time tracking              |
| Habits           | Daily and weekly schedules, check-ins, streaks, history grid                                                                                             | Today’s habits, streak, heatmap                     | Health data imports        |
| Images and icons | Upload library, built-in icon set, emoji, cover images                                                                                                   | Image, photo rotation, link tiles                   | Image generation by agents |
| Tracker          | Things an agent follows for the owner, by group and status                                                                                               | Needs attention, items by group, filter             |                            |
| Notes            | Block editor that saves as you type, nested notes, tags, favourites, archive, links, history, daily notes, templates, Markdown import and export, search | Pinned note, recent pages, quick capture            | Note databases             |
| Deck widgets     | Free-form cards a person or agent defines                                                                                                                | Text, number, list, chart, link, embed, custom HTML | Shareable widget recipes   |

“Images and icons” is read here as a media library plus image and icon-tile widgets.

### Dashboard

- Drag, resize, add and remove widgets on a grid, with separate layouts for desktop and phone.
- Several named dashboards, such as Home, Work and Weekend.
- Widget settings generate their own edit form from the module’s schema.
- Agent changes appear on an open dashboard within 5 seconds, without a reload.
- A command palette searches everything and adds items from the keyboard.

### Custom HTML widgets

Agent-written HTML runs in a sandboxed frame with no access to the app, its session or the network. It receives only the data named in its settings.

## MCP and agent access

MCP is a first-class interface: a feature is not finished until an agent can use it.

### Tool design

Tools are grouped by job and generated from the command definitions, keeping the list short enough for agents to choose well (target: under 40).

| Group         | Examples                                                              |
| ------------- | --------------------------------------------------------------------- |
| Discover      | `deck_overview`, `search`, `widget_types`                             |
| Content       | `tasks_add`, `habits_check_in`, `notes_update`, `events_edit`         |
| Configuration | `dashboard_arrange`, `widget_update`, `theme_edit`, `settings_update` |
| Safety        | `activity_list`, `undo`, `trash_restore`                              |

- Batch operations, so “plan my week” is a few calls, not fifty.
- Notes accept and return Markdown, and support editing single blocks.
- Configuration changes can be previewed with a dry run.
- Deletes go to trash. Permanent deletion and following a calendar are UI only.
- A separate read-only endpoint serves agents that should never write.

### Connecting each agent

Access [Managed OAuth](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/managed-oauth/) lets agents sign in with no auth server of our own.

| Client                | Route                                            | Result                                       |
| --------------------- | ------------------------------------------------ | -------------------------------------------- |
| Claude                | Remote MCP connector with OAuth                  | Works                                        |
| Microsoft 365 Copilot | Copilot Chat with the MCP address added by hand  | Works. A work tenant may need admin approval |
| Muse                  | Custom connector over streamable HTTP with OAuth | Works                                        |
| ChatGPT and dots      | Custom MCP server added as a ChatGPT plugin      | Not tested yet                               |

The first three sign in, read and write. If Access OAuth stops working for one, the fallback is Cloudflare’s [OAuth provider library](https://github.com/cloudflare/workers-oauth-provider) inside the Worker.

### Trust and safety

- The activity log records which connected client made each change. Client names are self-reported, so this is a record, not a security control.
- Text from calendar feeds and imports is marked as untrusted when returned to agents.
- Work calendar or email data copied into a personal deck may breach employer policy. Check before connecting a work tenant.

## Theming, deployment and open source

A newcomer clicks one button, switches on Access and has a themed deck without touching code.

### Theming

- All colour, type, radius, shadow and motion values are design tokens exposed to Tailwind. Components never hard-code them.
- The default theme is **Fun**, taken from POB’s design system, with light and dark modes.
- Owners edit themes in the UI or over MCP, then export and import them as JSON.
- Contrast is checked on save, so a custom theme cannot silently become unreadable.

### First deployment

1. Click **Deploy to Cloudflare** in the README. It [copies the repo and creates D1 and R2](https://developers.cloudflare.com/workers/platform/deploy-buttons/).
2. The deploy script applies database migrations.
3. Open the deck, which shows the setup guide.
4. Enable Access and Managed OAuth, then add the two values the Worker needs to verify sign-ins.
5. Choose a name and theme, then copy the MCP address into an agent.

Cloudflare’s button documentation does not describe setting up Access, so step 4 is manual. It is the main threat to the 10-minute target.

### Builds and updates

- Pushing to the main branch builds and deploys through Workers Builds.
- The button gives each owner a copy of the repo, so the project ships a GitHub Action that opens a pull request for new releases.
- Migrations only move forward and never drop owner data in a minor release.

### Open source

- MIT licence.
- The public repo holds no account ids, personal data or private assets.
- A module authoring guide, seed data and tests for the command layer and MCP tools.

## Releases, risks and open questions

### Releases

All are live. The parts of “done when” that need someone else, or time, are listed in [How POBdeck works](design.md#still-open).

| Release      | Scope                                                                               | Done when                                                             |
| ------------ | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| 0: Spike     | Bare Worker, Access, three MCP tools, deploy button                                 | Claude, Muse and Copilot each read and write; a clean account deploys |
| 1: Core      | Module contract, command layer, activity log, dashboard, theme tokens, deck widgets | An agent can build a dashboard from nothing                           |
| 2: Daily use | Tasks, habits and the tracker                                                       | POB runs the day from it                                              |
| 3: Capture   | Notes, images and icons                                                             | A note written by an agent can be edited by hand, and back            |
| 4: Time      | Calendar and ICS feeds                                                              | Work and home events show together                                    |
| 5: Public    | Theme editor, setup guide, updater, docs                                            | Someone else deploys it without help                                  |

### Risks

| Risk                                                                                                                             | Response                                                      |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| An agent cannot complete OAuth through Access                                                                                    | The three above can; fall back to an in-Worker OAuth provider |
| Cloudflare bot blocking stops agent traffic ([reported case](https://oddbit.id/en/articles/cloudflare-block-ai-bots-mcp-server)) | Cover it in the setup guide and a connection check            |
| The block editor grows into its own project                                                                                      | Built on an existing editor, Tiptap                           |
| An agent makes a sweeping wrong change                                                                                           | Dry run, activity log, undo and trash                         |
| Too many modules at once                                                                                                         | Ship in the order above; each release must be usable          |

### Open questions

- [x] Where does the Fun design system live? In POB’s own `design-system` repo. The deck copies its tokens and styles.
- [x] Is one owner per deployment right, or should a partner or family member sign in? One owner.
- [ ] Are read-only calendar feeds enough for version 1, or is two-way sync essential? Built as read-only.
- [ ] Does “images and icons” mean a library and widgets, or something else? Built as a library and widgets.
- [x] Which Microsoft 365 tenant will Copilot use: personal project or work? Work.
