# POBdeck: build plan

Draft, 22 December 2026. Covers Releases 0 to 5 from the [PRD](PRD.md).
Release 0 is planned in detail. Later releases are outlines, to be revised when
the release before them is finished.

## Decisions that shape every release

| Topic | Plan |
| --- | --- |
| Agent sign-in | Keep `/mcp` behind Access and turn on Managed OAuth. Exclude it from Access only if a client cannot sign in that way (see Release 0, step 4). |
| Token checks | Verify `Cf-Access-Jwt-Assertion` with `jose`: signature, issuer and audience, on every data and MCP request. |
| MCP server | `createMcpHandler` from `agents/mcp/server`: stateless, streamable HTTP, no Durable Object. |
| Command layer | Each command declares a name, a Zod input schema, a read or write flag and a handler. The web API and the MCP tools are both generated from that list. |
| Front end | React 19, Tailwind 4 and Vite, matching the design system. npm for packages. |
| Owners | One owner per deck. The actor recorded on every change leaves room to add a partner later. |
| Design system | Copy what POBdeck needs into this repo. The design system package is private and unpublished, so a stranger's build could not install it. |
| Local development | A separate dev entry file supplies a fake identity. The deployed Worker never imports it, so no setting can switch it on in production. |

## Release 0: spike

**Goal:** prove agent sign-in and one-click deploy before building any module.

### Step 1: build and test locally

- Set up the repo: Git, TypeScript, Vite with the Cloudflare plugin, Vitest, Wrangler config with no resource ids.
- One migration creating one `records` table. It holds notes and activity entries, told apart by a `kind` column, because Release 0 allows only one table.
- Three commands: `deck_overview`, `notes_add` and `activity_list`. A note and its activity entry are written in one D1 batch, so neither can exist alone.
- Access token checks. With no Access settings, every route returns the setup guide or an error, never data.
- A placeholder page in the Fun theme that shows notes and activity, and refreshes every few seconds.
- Tests for the commands, the MCP tools, and missing, expired, wrongly signed, wrong-issuer and wrong-audience tokens.

**Done when:** the tests pass, and the page shows a note added through a local MCP client.

**Status: done, 22 December 2026.** Built and checked locally only. Two findings:

- Stay on version 1 of `@cloudflare/vite-plugin`. Version 2 drops Wrangler config, and the deploy button then ignores the `deploy` script, so a new owner's migrations would not run.
- `agents` needs one exact version of `@modelcontextprotocol/server` (2.4.0 for `agents` 0.37.1). Upgrade the two together.

### Step 2: deploy privately

- Create a private GitHub repo and connect it to Workers Builds.
- The `deploy` script applies migrations by binding name, then runs `wrangler deploy`.
- Store the Access team domain and audience as Worker secrets, so a later deploy does not remove them.
- Check that a push to main deploys, and that the deck serves only the setup guide.

**Owner does:** authorise Cloudflare to read the repo.

**Status: done, 22 December 2026.** A push to main builds and deploys.

**Findings**

- The first deploy worked from a local machine. The live deck serves only the setup guide, and refuses data requests with no token or a forged one.
- Wrangler finds the D1 database by name, so no id is needed in the repo. The database must exist before migrations run: `npx wrangler d1 create pobdeck`.
- The API token that Workers Builds creates does not include D1 edit permission, according to Cloudflare's docs. It must be added, or migrations fail. Check in step 5 whether the deploy button has the same problem.

### Step 3: turn on Access

- Create the Access application, allow only the owner, and enable Managed OAuth with dynamic client registration.
- Add the agents' callback addresses to the allowed list:
  - Claude: `https://claude.ai/api/mcp/auth_callback`
  - Copilot declarative agent: `https://teams.microsoft.com/api/platform/v1.0/oAuthRedirect`
  - Copilot Studio: the address it shows after the connection is created, if it shows one
  - Muse: `https://agent.meta.ai/api/hatch/oauth/callback` and `https://muse.ai/api/hatch/oauth/callback`, from other projects' reports
- Try the `workers.dev` address first, because that is what a new owner will have. If Managed OAuth does not work there, use a custom domain and record that a domain is required.
- Confirm that requests without a sign-in get no data from the page, the API, `/mcp` or preview addresses.

**Owner does:** the Access dashboard steps. The current Wrangler login has no Access permissions.

**Status: done, 22 December 2026.** Results are in [spike-results.md](spike-results.md). Managed OAuth works on `workers.dev`, so a custom domain is not required.

### Step 4: connect the agents

Test in this order: Claude, Copilot, Muse. For each, record sign-in, a read, a write, the write appearing on the page, and reconnecting after the access token expires (15 minutes by default).

**Status: all three clients connect, read and write, 22 December 2026.** The fallback below is not needed.

If a client fails, first rule out callback addresses and bot blocking. If Access itself is the cause:

1. Move sign-in for agents into the Worker with `@cloudflare/workers-oauth-provider`, which needs a KV namespace.
2. Make only `/mcp`, the token and registration routes, and the OAuth discovery routes public in Access.
3. Keep the approval page behind Access, so only the owner can approve an agent.
4. Change the rule in `CLAUDE.md`: `/mcp` would then check the Worker's own tokens, not the Access token.

Never make `/mcp` public without step 1 in place. Doing so would let anyone read and write the deck.

Use made-up notes for the Copilot test. A work tenant may also need its admin to allow the connection.

### Step 5: test the deploy button

- Check the repo and its history for ids, secrets and personal data, then make it public under the MIT licence. Approved by the owner on 22 December 2026.
- Deploy from the button into a clean Cloudflare account and record the time taken.
- Write `docs/spike-results.md` with the results and the sign-in decision. Mark anything untested as untested.

### Known limits of the spike

- No undo or trash. The three tools can only add notes, so this is a stated exception to the "every write is reversible" rule. Release 1 stage 1 removed it.
- The activity log cannot always name the agent. Clients on the newer MCP protocol send their name with every request. Older ones send it only when connecting, which a stateless server cannot remember, so the log records their User-Agent header instead.

## Release 1: core

**Goal:** an agent can build a dashboard from nothing.

Built in four stages, each usable on a live deck:

| Stage | Items below | Status |
| --- | --- | --- |
| 1. Safe changes | 1, 2, the note, activity, undo and trash tools from 9, and a light, dark or automatic setting | Live, 22 December 2026 |
| 2. First dashboard | 3, 4, the grid from 5, and text, number, list and link widgets | Live, 22 December 2026 |
| 3. Look and layout | 6, phone layouts and several dashboards from 5 | Live, 22 December 2026 |
| 4. Richer widgets | The rest of 7 and 9 | Live, 22 December 2026 |

How stage 1 works, for later stages to build on:

- Each kind of record has its own table with the same columns, and is listed in `src/worker/commands/types.ts`. Undo and trash then work for it with no further code.
- A write command puts its changes in a draft. The core saves the records, their history and the activity entry together, so a command cannot skip the log.
- Tables for dashboards, widgets and themes are added in the stage that first uses them.
- Migration 0006 dropped the unused Release 0 `records` table, which still held copies of early notes.
- Permanent deletion is on the page only, a stated exception to the rules that agents can use every feature and every write is reversible. It removes the item and its history, and keeps a log entry with no content. A record type that is part of another sets `belongsTo`, so it goes too.

1. **Storage and history.** Tables for settings, dashboards, widgets, themes, activity and trash. Every record gets an id, timestamps, version and last actor. A write with an old version number is refused.
2. **Undo.** Each write stores the before and after states. Undo is itself a logged write, and is refused if the record has changed since.
3. **Module contract.** A folder declares migrations, settings schema, commands, tools, screens and widgets. The build discovers it. Prove the contract with Deck widgets as the first module.
4. **Migrations across modules.** Wrangler reads one migrations folder, so a build step gathers module migrations into one ordered list and fails if a released one changes.
5. **Dashboard.** Grid with drag, resize, add and remove; separate desktop and phone layouts; several named dashboards; edit forms generated from settings schemas.
6. **Theme tokens.** Fun, light and dark, stored in D1 and applied as CSS variables.
7. **Deck widgets.** Text, number, list, chart, link, embed and custom HTML. Custom HTML runs in a sandboxed frame with no same-origin access and a content policy that blocks the network.
8. **Repeated writes.** Copilot once saved the same note twice in the spike. If it happens again, stop the same agent creating the same thing twice in quick succession. A repeated edit or delete is already refused, because its version is out of date.
9. **Agent tools.** Overview, search, schema description, layout, widget, theme, module, activity, undo and restore. Add dry runs for configuration changes and a separate read-only endpoint.
10. **Live updates.** The page asks for changes since its last known activity entry every few seconds. This meets the 5-second target without WebSockets, which Access does not support when it is enabled per Worker.

**Done when:** an agent starting from an empty deck builds a working dashboard, the owner edits it by hand, and either can undo the other's changes.

How stage 2 works:

- Modules are described in [modules.md](modules.md). Screens were added with Tasks. Module settings and switching a module off wait until something needs them.
- Notes became a module, so the contract is tested by one with its own records and commands as well as by the deck widgets.
- The page and the Worker share one set of layout rules, in `src/shared/grid.ts`, so agents read the positions the owner sees.
- A move that pushes other widgets aside changes them too. Undoing it is refused if any of them has changed since.
- Phones show the widgets in one column. Stage 3 added moving and resizing there.

How stage 3 works:

- Each widget has a desktop place, 12 columns wide, and an optional phone place, 4 columns wide. Until the phone layout is first arranged, it follows the desktop order at full width.
- Deleting a dashboard leaves its widgets as they are, so restoring it brings them back.
- Fun and Corporate are built in, with their values in `tokens.css`. The deck stores which theme is in use, and the colours of custom themes.
- A custom theme sets eight colours each for light and dark, and round or square corners. Other shades are mixed from these. It is refused if text or buttons would be hard to see.
- People can switch and delete themes on the page. Only agents can create them until the theme editor in Release 5.

How stage 4 works:

- Custom HTML is served from `/frames/:id` in two nested sandboxed frames with their own content policy. The outer one stops the HTML from navigating itself to another site. Tested in Chromium only: fetch, images, pop-ups, frames and navigation to another address were all blocked.
- The page's own policy allows frames from any `https` site, for embeds.
- A dry run is part of the core, so every write has one, including those from modules.
- `/mcp/read` lists only the read tools. Access gives both addresses the same sign-in.
- Search was for agents only until the command palette in Release 2.
- A chart shows one set of numbers. Several sets on one chart wait until something needs them.

**Main risk:** the module contract is wrong. Review it again after Tasks, before Habits is built.

## Release 2: daily use

**Goal:** the owner runs the day from it.

1. **Tasks.** List and kanban, categories, custom columns, due dates, priority, subtasks and repeats. Widgets: due today, one column, counts.
2. **Review the module contract** against what Tasks needed, and fix it.
3. **Habits.** Daily and weekly schedules, check-ins, streaks, history grid. Widgets: today's habits, streak, heatmap.
4. **Command palette.** Search across modules and add items from the keyboard.
5. **Batch tools**, so an agent can plan a week in a few calls.
6. **Installable web app** for phone use.
7. **Tracker.** Things an agent is following for the owner, such as a delivery or a renewal. Each has a group, a headline, details, a source, a next date and a status: needs you, watching or waiting. It can hold a suggested request to copy back to the agent. Widgets: needs your attention, and the list by group with filters.

The time zone and day start are deck settings, because due dates, repeats and streaks all depend on them. They start as Europe/London and midnight.

**Status:** finished, 22 December 2026. The owner has installed the app on a phone, and its icon and sign-in work.

How the installable app works:

- The manifest and icons are plain files in `public/`. Access protects them like everything else, so the page asks for the manifest with the sign-in cookie.
- There is no service worker. Browsers no longer need one to install an app, and an offline copy would keep the owner's data on the phone.
- When the sign-in has run out, Access answers the app's requests with a 401 or a redirect. Both show a **Sign in** button that reloads the page.

How tasks work:

- A task is done when it is in the `done` column. That column can be renamed and moved, but not deleted.
- Deleting a column or category leaves its tasks as they are, so restoring it puts them back. Until then they show in the first column, or with no category.
- Completing a repeating task creates the next one in the same change, so one undo reverses both.
- Adding, changing and deleting tasks all take several at once, which covers item 5 for tasks.
- Every task command reads all open tasks, up to 1,000. This keeps ordering simple.

What the module review found:

- The contract held. Habits needed no change to it.
- Form parts, colours, reordering and reading several records moved from Tasks into shared code.
- The PRD aims for under 40 tools. Merging the six for task columns and categories into two leaves 39 with the Tracker and `record_read`, so Release 3 needs either more merging or a way to switch modules off. Images added two, and merging the three theme tools into one kept the total at 39.

How habits work:

- There is one check-in record for each habit and day. Its id is made from both, so two agents cannot create it twice.
- Clearing a day sets its count to 0 instead of moving it to the trash.
- Streaks are worked out when read, from the last year of check-ins. Older ones are read only when a streak runs back that far.

**Done when:** the owner has used it daily for two weeks without needing another task app.

How the tracker works:

- One tool adds and updates, up to 50 items at a time, so an agent can refresh everything in one change.
- A new item with the title of an open one is refused, with the id and version to update.
- Done items are kept, and can be reopened. There can be up to 200 open items.

How the command palette works:

- It uses the same `search` command as agents. Each module says how to open its results, so the palette knows nothing about tasks or notes.
- `record_read` reads any one item. Lists leave out older notes and done tasks, so neither the page nor an agent could open those after finding them.
- Enter pressed before results arrive waits for them, so it opens a match instead of adding a duplicate.

What the first real use found, when an agent rebuilt the owner's dashboard:

- It worked in one go: 31 tracked items in one call, two habits with their history, and 11 widgets.
- Its client could not send a null date. An empty string or the word null now count as none.
- It had to read the deck again between arranging the desktop and phone layouts. Arranging now returns the new versions.
- It looked plainer than the page it replaced, although the colours were the same. Agents had to guess heights without seeing the page, so widgets were cut off or half empty. Widgets now fit their content, and can have icons and other box styles. Tracked items and the banner were redesigned, an agenda widget was added, and `widget_types` gives advice on layout. Widgets made before that also fit their content now, unless they fill their box.
- A habit cannot have a planned day off, which breaks a streak. Consider this later.

### Replacing the owner's current dashboard

POBdeck should be able to recreate the page the owner uses now, which an agent republishes as a snapshot. Compared on 22 December 2026:

| Part of the current page | In POBdeck |
| --- | --- |
| Items an agent tracks, with status filters and details | Tracker. The filters are on its page, and a filter widget does the same for a dashboard |
| Banner for what needs attention | Tracker widget |
| Summary of the day, and headline numbers | Text, list and number widgets, which an agent can update |
| Habit streaks | Habits |
| Coming up, from work and family calendars | Agenda widget, which an agent fills in. Live calendars are in Release 4 |
| Picture of the day | Image widget, brought forward from Release 3 |
| Small game | Custom HTML widget. Tried with a small game |
| Search | Search palette, for the whole deck |
| Show or hide sections | Add, remove and arrange widgets |
| Compact layout | Missing. A density setting would fit with the themes |

## Release 3: capture

**Goal:** a note written by an agent can be edited by hand, and back.

1. **Editor trial.** Compare BlockNote and Tiptap on Markdown round trips, bundle size and licence before choosing. Done: the [results](editor-trial.md) recommend Tiptap with our own Markdown conversion.
2. **Notes.** Nested pages, slash menu, page links, search, Markdown import and export. Widgets: pinned note, recent pages, quick capture.
3. **Block editing for agents.** Stable block ids, so an agent can change one block without rewriting the page.
4. **Images and icons.** R2 uploads with type and size limits, served only through the signed-in Worker. Built-in icons, emoji and covers. Widgets: image, photo rotation, link tiles.

**Status:** images from item 4 built early, 22 December 2026, because the owner's current dashboard has a daily picture. Text is shown with Markdown formatting from the same day, with buttons for writing it. It stays stored as Markdown, so the editor chosen in item 1 has to read and write that without losing anything. The rest of the release was built the same day.

How notes work:

- A page is a note with a title. Notes from before there were pages are unchanged, and quick notes still need only text.
- Block ids are made from each block's words, because Markdown has nowhere to keep them. With the note's version, that is enough to refuse an edit to a block that has changed.
- Nothing was added to the list of tools. Reading blocks and page titles is part of `notes_list`, and block edits are part of `notes_update`, so there are still 39.
- A note that has been typed but not saved is kept until the page is closed.
- Deleting a note deletes up to 14 inside it, because D1's free plan limits the queries in one request.
- The editor is a separate download of 161 KB, compressed, fetched when someone starts to write.

The test for this release is `tests/editor.test.ts`. It passes a set of notes, and 400 made at random, from Markdown to the editor and back.

**Done when:** a set of test notes survives agent to editor to agent with nothing lost.

**Main risk:** Markdown cannot hold everything a block editor can. Limit version 1 to blocks that convert cleanly.

**Next:** the [Notes plan](notes-plan.md) makes Notes much richer.

## Release 4: time

**Goal:** work and home events show together.

1. **Own events.** Create and edit, with month, week and agenda views.
2. **ICS feeds.** Read-only Google and Outlook feeds, refreshed by a scheduled job. Handle repeats, exceptions, time zones and all-day events.
3. **Feed safety.** Fetch only public HTTPS addresses, with size and time limits. Treat feed addresses as secrets: never log them or return them to agents. Mark feed text as untrusted in tool results.
4. **Widgets.** Today, next up, month.

**Status:** built 22 December 2026. The owner still has to add their feeds.

How the calendar works:

- Each run of the schedule refreshes one feed, the one that has waited longest. That fits the free plan, which allows 10 ms of processing. A typical file took about 7 ms to read here, and one of 2.3 MB with 1,600 current events about 40 ms.
- The repeat rules are our own, because that is much less code to run. Tests compare them with ical.js on 600 random rules.
- Windows time zone names are translated. A zone that Outlook made up is matched by its offsets in winter and summer.
- Rules that repeat by the hour, by week number or by day of the year are shown once only.
- Feed addresses are in a table of their own, with nothing in the history. Only the page can add a feed, which is the one exception to agents being able to do everything, along with permanent deletion.
- Merging the three dashboard tools into `dashboard_edit` made room for the two calendar tools, so there are still 39.

**Done when:** one work and one home feed match their source calendars for a month, including repeats and a clock change.

**Check first:** whether the employer allows its calendar to be published to a personal deck.

## Release 5: public

**Goal:** someone else deploys it without help.

1. **Theme editor** with contrast checks on save, and JSON import and export.
2. **Setup guide** built into the deck, with a connection check that spots missing Access settings, wrong audience values and bot blocking.
3. **Updater.** A GitHub Action that opens a pull request for each new release. Test it on a copy that is one release behind and has data in it.
4. **Docs.** README, module authoring guide, seed data and licence.
5. **Export.** A full download of the owner's data, which also serves as a backup before updates.
6. **Release checks.** Accessibility, load time under 2 seconds, and a security review.

**Status:** built 22 December 2026. Someone else still has to deploy it, and the deploy button still has to be tried on a clean account.

How it works:

- The setup guide reads `/setup/status`, which needs no sign-in. It gives the kind of problem and never the settings themselves. A page that is refused for its sign-in now shows the guide too, so a wrong Audience tag explains itself.
- For the connection check, the Worker asks for its own `/mcp` address with no sign-in and the names of four agents. This needs the `global_fetch_strictly_public` flag, which also stops the deck's other requests from skipping Cloudflare's public checks.
- The ZIP is put together in the browser, so a deck with many pictures does not run into the free plan's processing limit.
- A copy made by the deploy button may share no history with this repo, so the updater applies the difference between two releases instead of merging. `wrangler.jsonc` is combined setting by setting, because Cloudflare writes ids into every copy.
- The updater was tried on a copy at Release 3 with a history of its own, a database id and a note in its database. It ended up the same as Release 5, apart from its id, and the note was still there after the migrations. The part that opens the pull request has not run on GitHub yet.
- `export_read` and `connection_check` are for the page only, so the number of tools is still 39.

Release checks, 22 December 2026:

- **Accessibility:** axe found no WCAG 2.2 AA problems it can detect on ten pages, in light and dark, or in the theme editor, settings and setup guide. That was in Chromium. Nobody has tried it with a screen reader.
- **Security:** a review found no serious problems. It led to these changes: a malformed or hostile event can no longer stop a calendar from loading, agents cannot restore a calendar the owner stopped following, and the README says what an agent's sign-in can reach.
- **Load time:** on the live deck, the page and its first dashboard were ready in 0.55 to 0.7 seconds, and in 2.05 seconds the first time after a deployment. Built files are now kept by the browser, so it stops asking for them on each visit.

**Done when:** someone who has not seen the project deploys it in under 10 minutes using only the README.

## Open decisions

| Decision | Needed by | Suggestion |
| --- | --- | --- |
| What does "images and icons" mean? | Release 3 | A library plus widgets, as the PRD assumes |
| Are read-only calendar feeds enough? | Release 4 | Yes for version 1 |

## Sources checked, 22 December 2026

- [Access Managed OAuth](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/managed-oauth/)
- [Access for Workers](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)
- [Self-hosted Access applications](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/)
- [MCP handler for Workers](https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/)
- [Deploy buttons](https://developers.cloudflare.com/workers/platform/deploy-buttons/)
- [Claude connector sign-in](https://claude.com/docs/connectors/building/authentication)
- [Microsoft 365 Copilot MCP plugins](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/build-mcp-plugins)
- [Copilot Studio MCP servers](https://learn.microsoft.com/en-us/microsoft-copilot-studio/mcp-add-existing-server-to-agent)
- [Muse walkthrough, third party](https://www.arcade.dev/blog/connect-meta-muse-mcp-gateway/)
