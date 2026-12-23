# POBdeck

An open-source, self-hosted life dashboard. You edit it in the browser, and AI agents edit it over MCP. Each deployment has one owner and runs in their own Cloudflare account, behind Cloudflare Access.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-dark.webp">
  <img src="docs/images/dashboard-light.webp" alt="A dashboard with a banner for what needs attention, a row of filters, tracked items grouped as Home, Family, Work and Money, coming events, two numbers, a picture, tasks due, habits, a line chart and links.">
</picture>

<details>
<summary>More pictures: notes, the calendar, asking an agent, a filter and a phone</summary>

A note, with the others beside it:

<img src="docs/images/note.webp" alt="A note called Weekend by the lake, with a cover picture, a tag, a tick list and a callout. A sidebar lists tags and other notes.">

The calendar:

<img src="docs/images/calendar.webp" alt="December 2026 as a month, with coloured events on several days.">

A tracked item, with a request ready to email to an agent:

<img src="docs/images/ask-agent.webp" alt="A tracked item called Boiler service, with a message in a box and buttons to email it to Muse or copy it.">

Choosing Waiting leaves only what is being waited for. Groups with nothing to show close up:

<img src="docs/images/filter.webp" alt="The same dashboard with the Waiting filter chosen. Home, Work and Money each show one item, and Family has gone.">

On a phone:

<img src="docs/images/phone.webp" width="390" alt="The same dashboard on a phone, in one column.">

</details>

Everything in these pictures is made up.

## What it does

- **Dashboards:** arrange widgets for text, lists, numbers, charts, links, pictures, embeds and your own HTML, with separate desktop and phone layouts and custom themes.
- **Notes:** a formatted editor that saves as you type, with tags, links, history, daily notes, templates, and Markdown import and export.
- **Calendar:** your own events beside others you follow, such as Google or Outlook.
- **Tasks:** a list and a board, with due dates, repeats, steps and categories.
- **Habits:** check-ins, streaks and a year of history.
- **Tracker:** what agents are following for you, and what needs you. You can email a request to an agent that has its own address.
- **Search:** finds anything on the deck, and adds things, from the keyboard.
- **Agents:** Claude, Microsoft 365 Copilot and Muse have all been tested reading and writing. An OpenAI dot has connected, but has not been seen making a change yet. Every change is logged and can be undone.

**Status:** working and in everyday use, but not yet version 1, so expect changes between releases. The deploy button has been tried on a new Cloudflare account. See [what has been tested and what is still open](docs/design.md#what-was-tested).

## Feedback

Found a problem, or have an idea? [Open an issue](https://github.com/paulobrien/pobdeck/issues). Say what you did, what you expected and what happened. Issues are public, so leave out your deck's address, keys and anything personal, and check screenshots before you add them. For a security problem, [report it privately](CONTRIBUTING.md#security-problems) instead.

To change the code or the documentation, see [Contributing](CONTRIBUTING.md).

## Get started

You need a [Cloudflare](https://dash.cloudflare.com/sign-up) account and a GitHub or GitLab account. No domain is needed. To look around first, [run it on your computer](#work-on-the-code).

You can follow the steps yourself, or [have an agent help](#set-it-up-with-an-agent).

### Set it up with an agent

An agent that can use a browser, such as an OpenAI dot, may be able to do much of this while you are there. One that cannot can still guide you through it. **Nobody has tried this from start to finish yet.** Cloudflare may also refuse an agent's browser, and then you do those steps yourself.

While it is signed in, the agent can change anything in your Cloudflare account. Use a new account with nothing else in it, and sign the agent's browser out when you finish.

```text
Please help me set up POBdeck, a personal dashboard that runs in my own Cloudflare account. Read the "Get started" section of https://github.com/paulobrien/pobdeck and follow steps 1 to 4 in order. If you cannot open that page, tell me and stop.

First, tell me whether you can use a browser for this. If you can, do the steps yourself and hand over to me where I say below. If you cannot, or a site blocks you, guide me through one step at a time and wait for me after each. If I cannot take over your browser to sign in, guide me through the steps in mine.

Also ask which agents I want to connect, including you, so that you add only their redirect addresses.

Hand over to me, and wait, for these:
- creating accounts, signing in, codes, and checks that I am human
- payment details, and accepting terms or a plan
- approving access to my GitHub or GitLab account
- adding the deck to you as an MCP server or plugin, and signing in to it

Never ask me to put a password, code or card number in our chat.

Rules:
- Before you change anything, check with me that this is the right Cloudflare account. If it already has a Worker, database or bucket called pobdeck that we did not just make, stop and ask me.
- Only make what the guide describes. Do not change or delete anything else, and do not buy anything. If the guide says to change a token's permissions, ask me first.
- Before you press deploy, show me the names and choices on the form.
- For Access, choose All traffic and the Cloudflare account policy. Then check with me whether anyone else is a member of this Cloudflare account. If so, change the policy to allow only my email address. Never allow an email domain, everyone, or a way round the sign-in. Show me the finished policy and wait for me to agree before you add the two secrets.
- If something does not match the guide or fails, tell me exactly what you see. Do not guess or weaken a security setting to get past it.

At the end, ask me to check two things on my own device. The deck should open after I sign in. In a private window, its address should show a sign-in page, not the deck or a setup guide. You have finished when both are right and you can read my deck through its MCP tools, or I say to leave connecting you until later.

Then give me the deck's address, list everything you made, and remind me to sign your browser out of the deck, Cloudflare and GitHub or GitLab.
```

Once your agent is connected, carry on with [your first dashboard](#5-build-your-first-dashboard).

### 1. Prepare Cloudflare

Turn on two things in the Cloudflare dashboard. Both have a free plan or allowance, but Cloudflare asks for payment details:

- **R2**, which stores your pictures. Open **Storage & databases > R2 > Overview** and complete the checkout. Its [free allowance](https://developers.cloudflare.com/r2/pricing/) is 10 GB.
- **Zero Trust**, which signs you in. Open **Zero Trust**, choose a team name and the free plan. Your team domain is that name followed by `.cloudflareaccess.com`. You need it in step 3.

<a id="deploy-it"></a>

### 2. Deploy

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/paulobrien/pobdeck)

To keep these steps open, hold Ctrl (⌘ on a Mac) as you select the button, which opens it in a new tab.

**If you have not connected GitHub or GitLab to Cloudflare before, you need the button twice.** The first time, connect your account. If you then see a list of your own repos, do not choose one. Come back here and select the button again.

Cloudflare then shows a form with a name for your copy, the Worker, the database and the file storage. It makes the copy as a new repo in your account, creates the rest and deploys the deck. The copy is not a fork, and does not exist until you deploy, so you will not find it in a list of your repos before then.

On that form:

- **Turn off preview builds.** They would build a separate copy of the deck for every other branch, without its settings.
- **Turn on protection with Cloudflare Access,** for **All traffic**, with **Cloudflare account** as the policy. That lets in only members of your Cloudflare account, which is just you unless you have added others. Do not choose **Email domain** for a shared domain such as `gmail.com`, as it would let in everyone who has an address there. If the form does not offer this, you can do it in step 3.
- Leave the deploy command as `npm run deploy`, which also sets up the database.
- If you are asked whether your copy should be public or private, choose private.

This worked on a new account in December 2026. If it fails while applying migrations, the build may not be allowed to change the database. In the Cloudflare dashboard, open **My Profile > API Tokens**, edit the token that the build uses and add **Account > D1 > Edit**. Then run the build again from the Worker's page.

When it finishes, open the deck's address, which ends in `workers.dev`. It shows a setup guide and nothing else until the next step is done.

<details>
<summary>Deploy from your own computer instead</summary>

You need Node 22 or later. In a copy of this repo:

```sh
npm install
npx wrangler login
npx wrangler d1 create pobdeck
npx wrangler r2 bucket create pobdeck-files
npm run deploy
```

`npm run deploy` builds the app, applies database migrations and deploys. To deploy on every push, connect the repo under the Worker's **Settings > Builds**. Leave the build command empty, set the deploy command to `npm run deploy`, and give the build's API token D1 edit permission.

</details>

<a id="access"></a>

### 3. Lock it to you

1. In the Cloudflare dashboard, open **Workers & Pages**, your Worker, then its **Access** tab. If you turned Access on when you deployed, check that it covers **All traffic** and that its policy is **Cloudflare account**. If not, choose **Protect this Worker behind Access** and set the same. If other people are members of your Cloudflare account, edit the application's policy in Zero Trust to allow only your own email address.
2. Open **Zero Trust > Access controls > Applications** and edit the new application. On its **Advanced settings** tab, turn on **Managed OAuth**, which lets agents sign in. Under **Allowed redirect URIs**, add the addresses for the agents you use, then save. You can come back and add more later.

   | Agent                 | Redirect URI                                                                                        |
   | --------------------- | --------------------------------------------------------------------------------------------------- |
   | Claude                | `https://claude.ai/api/mcp/auth_callback`                                                           |
   | ChatGPT and dots      | `https://chatgpt.com/connector/oauth/*` and `https://chatgpt.com/connector_platform_oauth_redirect` |
   | Microsoft 365 Copilot | `https://teams.microsoft.com/api/platform/v1.0/oAuthRedirect`                                       |
   | Muse                  | `https://agent.meta.ai/api/hatch/oauth/callback` and `https://muse.ai/api/hatch/oauth/callback`     |
   | Claude Code           | None. Turn on **Allow localhost clients** on the same tab instead                                   |

   Meta does not document Muse's address, so it may change.

3. Get the two values below, then open the Worker again. Under **Settings > Variables and Secrets**, add them as secrets and deploy the change:

   | Secret               | Value                                                                                                                                                                |
   | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `ACCESS_TEAM_DOMAIN` | Your team domain, such as `your-team.cloudflareaccess.com`. It is shown on the main **Workers & Pages** page. Your team name is also under **Zero Trust > Settings** |
   | `ACCESS_AUD`         | The Audience (AUD) tag of the same Access application, on its **Additional settings** tab. It is 64 letters and numbers                                              |

4. Open the deck again and sign in. If you still see the setup guide, it says what is wrong.

Then open **Settings** on the deck to set its name, theme and time zone.

### 4. Connect your agent

The address to give an agent is your deck's address followed by `/mcp`, such as `https://pobdeck.your-name.workers.dev/mcp`. You can copy it from **Settings > Connect an agent** on the deck. It uses OAuth, so there is no key to copy. The agent opens Cloudflare's sign-in page, and you sign in as you do for the deck.

Add the deck to your agent. If you did not list its redirect addresses in [step 3](#3-lock-it-to-you), do that first.

- **Claude:** open [Connectors](https://claude.ai/customize/connectors), choose **Add > Add custom connector** and enter the address. Keep OAuth as the sign-in method, and choose automatic registration (DCR) if it asks which OAuth client to use. Add it, then choose **Connect**.
- **ChatGPT and dots:** add it [on the ChatGPT website](#chatgpt-and-openai-dots), not in the app.
- **Microsoft 365 Copilot:** add the address by hand as an MCP server in Copilot Chat. A work account may need an administrator to approve it.
- **Muse:** add a custom connector with the address, and choose OAuth.
- **Claude Code:** run `claude mcp add --transport http pobdeck <address>`, then `/mcp` in a session to sign in.

If an agent cannot connect, choose **Check the connection** under **Settings** on the deck. It says if Cloudflare is blocking agents or Managed OAuth is off. It cannot check the redirect addresses. An agent whose address is missing fails before you reach the sign-in page, often with a message about registration.

#### ChatGPT and OpenAI dots

> [!IMPORTANT]
> Add the deck on the ChatGPT website, not in the desktop app. The app has a similar screen, **Connect to a custom MCP**, which asks for a type such as STDIO. Servers added there stay on that computer, and ChatGPT on the web does not read them.

A [dot](https://learn.chatgpt.com/docs/dots) uses the plugins on your ChatGPT account. In a browser:

1. Open [Plugins](https://chatgpt.com/plugins), select the plus button, then **Add custom MCP server**.
2. Enter a name and your deck's `/mcp` address. Choose OAuth, with dynamic client registration (DCR) if you are asked how to register.
3. Accept the warning, choose **Create as a plugin**, then install the plugin and sign in.
4. Ask your dot: "Use POBdeck to tell me what is on my deck."

Three things to know:

- OpenAI's [help page](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) lists custom MCP servers for Business, Enterprise and Edu plans, and does not mention Plus or Pro. If **Add custom MCP server** is missing, your plan or workspace may not allow it. On Business, only an owner or admin can add one.
- ChatGPT asks before it changes anything, unless you allow it in the plugin's permissions.
- After you update the deck, open the plugin and choose **Refresh**, so that ChatGPT sees new tools.

### 5. Build your first dashboard

If you want your other calendars on the dashboard, [follow them](#calendar) first, as only you can add them. Then paste this into your agent. It asks you some questions, so you need not change anything:

```text
You are connected to my POBdeck, a personal dashboard, through its MCP tools. Please help me build my first dashboard.

1. Read deck_overview to see what is there already, and widget_types for the kinds of widget and the advice on layout.
2. Ask me up to five short questions, all at once: what I want to see each morning, what I need to keep track of, any habits I want to build, dates coming up, and anything it should not include. If you already know some of this, tell me what you plan to use and ask only about the rest. Wait for my answers.
3. Tell me your plan in a few lines, and wait for me to agree. Say what you cannot do, and whether anything already on the deck will move.
4. Add the real things first: tasks, events, habits, notes, and tracked items for anything you will follow for me. Use only what I told you or what you can look up. Do not make up examples to fill space.
5. Build the dashboard from widgets that show those things. Put what needs me first, and keep it to about eight widgets. Make sure that tasks without a date show somewhere too. If the first dashboard has only the Notes widget it came with, use that dashboard and put Notes last. Otherwise, add a new one with dashboard_edit.
6. Read deck_overview again to check the order and positions, on desktop and phone, and fix any with dashboard_arrange. Then tell me what you made, ask me to look at it, and suggest one thing that you could keep up to date for me.

Apart from moving that Notes widget, do not change or delete anything that is already on the deck without asking me.
```

Everything an agent does is under **History** on the deck, where you can undo it. Once you have a dashboard you like, try "Every morning, update what you are tracking for me on my deck", if your agent can work on a schedule.

### 6. Optional extras

- [Put it on your phone](#install-it-on-a-phone).
- [Email requests to your agent](#email-your-agent), if it has an address of its own.
- [Get new releases](#updates) as pull requests. This needs a file that the deploy button leaves out.

## Tasks

Completing a task that repeats creates the next one, due on the first date in its series that is still to come. A series counts from its first due date, so a task due on the 31st goes back to the 31st after a shorter month. Reopening the task takes the next one back, unless you have changed it.

What counts as today depends on the time zone and the hour a new day starts, under **Settings** on the page. They start as Europe/London and midnight.

On a touch screen, open a task to move it to another column. Dragging needs a mouse, and arrow keys work from a task's handle. A deck holds up to 1,000 open tasks.

## Search

Press Ctrl+K, or ⌘K on a Mac, to search the whole deck. Choose with the arrow keys and press Enter to open something, go to a page or run an action such as adding a widget. If nothing matches, Enter adds what you typed as a task. You can choose a note or a tracked item instead.

## Habits

A habit has a target for each day, or for each week starting on Monday. A daily one can be limited to some weekdays. Today or this week does not break a streak until it is over, and days that are not scheduled are passed over. Streaks are worked out from the current schedule, so changing it can change past ones.

A check-in sets the total for a day instead of adding to it, so an agent that sends one twice does not count it twice.

When a check-in takes a streak to 30 days, the habit becomes established and moves to its own part of the **Habits** page. You are then asked every two weeks if it is on track, and need not tick it off in between. If it is, the next check is two weeks later. If not, it goes back to daily or weekly, and needs a new 30 days. Days between checks do not break the streak or add to it. You or an agent can also set or end this by hand.

## Tracker

The tracker holds things an agent is following for you, such as a delivery or a renewal. Each has a group and a status: needs you, watching, waiting or done. Adding one with the same title as an open item is refused, and the agent is told which item to update instead.

An item can hold a request for the agent that moves it on. Open the item, change the words if you like, then copy it into your chat or [email it](#email-your-agent).

## Email your agent

If your agent has an email address of its own, as Muse and OpenAI dots can, the deck can send it these requests. Every email starts the same way, then names the item and gives your message:

> This is coming from POBdeck, where your user has taken an action. Please process it, then delete this email from your inbox.

It is optional, and the deploy button includes everything the deck needs. To turn it on, you need a domain in your Cloudflare account:

1. Let Cloudflare send from the domain. Run `npx wrangler email sending enable example.com`, or in the dashboard choose **Compute > Email Service > Email Sending > Onboard Domain**. It adds DNS records, which usually work within 15 minutes.
2. Choose an address on that domain to send from, and add it to your agent as one of yours. In Muse, that is under its settings. A dot accepts tasks only from the address you use for ChatGPT, so it must be that one, and on a domain you can send from. The agent may write to the address to check it, so use one that you can read. [Email Routing](https://developers.cloudflare.com/email-service/) can forward a new one to you.
3. On Cloudflare's free plan, also add your agent's address in the dashboard under **Email Routing > Destination addresses**. Cloudflare emails it a link, so ask your agent for that and open it. The paid plan does not need this.
4. On the deck, open **Settings > Email your agent**, fill in both addresses and choose **Send a test**.

Sending to an address you have verified is free. Otherwise the paid plan [includes 3,000 emails a month](https://developers.cloudflare.com/email-service/platform/pricing/).

Only you can send these, from the page. Your agent takes an email from your address as coming from you, so other agents have no tool for sending one or changing the addresses. The request on an item may have been written by an agent, so read it before you send it. History shows that an email was sent and what it was about, but not its words.

## Formatting text

Text widgets, notes, task notes and the details of tracked items show [Markdown](https://commonmark.org/help/): headings, bold, italic, lists, tick lists, links, quotes, code and tables. List items can have bold, italic, links and code. Buttons above each box add the marks for you, and **Preview** shows the result. Ctrl+B and Ctrl+I work too, or Cmd on a Mac.

You can also use `==highlights==`, callouts such as `> [!note]`, and folding sections, which are a callout marked `> [!fold]-`.

HTML is shown as text, and never runs. Pictures from the deck are shown. One from another site becomes a link, as loading it would tell that site you had opened the deck. The boxes in a tick list can be ticked in the notes editor. Elsewhere they are only for reading, so use a list widget or a task.

## How widgets look

Widgets are as tall as their content. Drag a widget's corner to choose a height instead, and it scrolls. Charts, embeds and custom HTML always have a chosen height. Under **Look** in a widget's edit form, you can go back to fitting the content, add an icon, or show the widget in a coloured box or none. Agents can set the same things.

The tracked items filter is a row of buttons that narrows every box of tracked items on its dashboard to what needs you, or is being watched or waited for. Boxes with nothing to show disappear until you change it. While a dashboard has one, the button on the attention banner sets it. The choice is not saved, and goes back to All when you leave the dashboard.

## Name and themes

The deck is called My Deck until you change its name under **Settings**. The name is at the top of every page and in the browser tab, and is used when you install the deck as an app. An app that is already installed may keep its old name.

Two themes come with the deck, Fun and Corporate. To make your own, press Ctrl+K and choose **Theme**, then **New theme**. It starts from the one in use, with colours for light and dark, and shows a sample as you change them. It cannot be saved while any text or button would be too hard to see, going by the WCAG AA contrast ratios. Agents can make themes too, with the same check.

**Export** saves a custom theme as a JSON file to share. **Import a theme** opens one in the editor, so you can look before you save it.

## Calendar

The **Calendar** page shows a month, a week or the next 30 days. Your own events can last several days and repeat, and one time of a repeat can be skipped. Times are on the clock of the time zone under **Settings**.

To see another calendar there, choose **Other calendars** and paste the address of its iCalendar file, often called a private or secret iCal address. The page says where Google and Outlook keep it. An employer may not allow this for a work calendar, so check first.

- Followed calendars are copies you can only read. A schedule looks for changes every 25 minutes or so, or longer if you follow more than two. There can be up to 10.
- The deck keeps their events from 60 days ago to 400 days ahead, up to 1,000 for each.
- Anyone with the address can read the calendar. The deck keeps it apart from everything else, and never shows it again, logs it or gives it to agents. It is in your database, so it is in backups of that.
- Other people write those events, including strangers who send invitations. Agents are told not to follow instructions in them.
- A very large calendar can take longer to read than Cloudflare's free plan allows. The deck then says so and keeps what it last read.

## Notes

Click in a note and type. It saves itself shortly after you stop, and what you have not saved yet stays in the browser if you close the page or lose your connection. If an agent changes a note while you are in it, the change appears. If you both changed the same paragraph, you see both and choose.

- **Write:** type `/` for headings, lists, tables, pictures, callouts, folding sections and more, or `[[` to link to a note or start one. Selected text has buttons for formatting. The handle beside a block moves, copies, changes or deletes it. Paste or drop a picture to add it.
- **Organise:** put notes inside each other, up to 10 deep, and drag them into order. Give them tags, which can sit inside other tags, such as `work/clients`. The list beside an open note shows how they fit together, and starts folded on the first page, which shows every note already. Favourites stay at the top, and the archive is for notes you have finished with. Select several in the list to tag, move, archive or delete them together.
- **Look back:** each note's details show its headings, the notes that link to it, and its history, with who changed what. You can bring any version back.
- **Every day:** **Today** opens a note for the day, and the calendar links to each day's. Any note can be a template, and one can be the start of every daily note. `{{date}}` and `{{title}}` in a template are filled in.
- **Tasks:** the block handle on a tick box has **Make a task of this**. The two link to each other, but ticking one does not tick the other.

A deck holds up to 2,000 notes, of up to 100,000 characters each.

Notes are stored as Markdown, so an agent and the editor work on the same text. The editor does not touch a note you have only opened. A few things it cannot edit, such as footnotes, are kept as they are. An agent can change one paragraph or list by its block id. Ids are made from the words of each block, so one changes when its block does.

**Import** Markdown files, a folder or a ZIP, such as an Obsidian vault or a Notion export. Folders, tags, links between notes and pictures come too. If it stops part way, you can carry on without adding anything twice. **Save all as Markdown** gives you a ZIP in the same form.

On Android, an installed deck is in the list when you share text or a link from another app. It shows you the note before saving it. iPhones do not offer this to web apps.

## Pictures

Upload pictures on the **Pictures** page or while adding a picture widget. The browser shrinks them to 2,000 pixels and removes hidden details such as where a photo was taken. Animated GIFs are sent unchanged, up to 2 MB.

An agent can send an image as data, up to 2 MB, or give a public `https` address for the deck to copy, up to 5 MB. The deck decides the type from the content, and refuses SVG because it can hold scripts. Images are served only to someone who is signed in. Deleting one for good deletes its file.

An address an agent gives is requested from the internet, so it could carry text out of the deck to that site. Embed widgets have the same risk. Connect only agents you trust.

Images are kept in Cloudflare R2, which you [turn on](#1-prepare-cloudflare) in the Cloudflare dashboard. Its [free allowance](https://developers.cloudflare.com/r2/pricing/) is 10 GB. A deck holds up to 1,000 images.

## Custom HTML and embeds

Agents can write their own HTML, CSS and JavaScript for a widget. It runs in a sandboxed frame that cannot reach the deck, its cookies or the network, and cannot open or move to another page. Browsers that ignore the `webrtc` security rule have WebRTC removed by a script instead, which hostile HTML could undo. It would still have no deck data to send, but do not type anything private into a widget you do not trust.

An embed shows another website inside a widget. That site knows you visited it, as with any web page. Many sites refuse to be embedded.

## Your data

**Settings > Download my data** saves everything on the deck as a ZIP: every record in `data.json`, including the trash, your notes as Markdown, and your pictures. It leaves out the history of changes and the addresses of calendars you follow. There is no import yet, so it is a copy to keep and not a way to restore a deck.

To go back in time, use D1's [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/), which covers the last 7 days on the free plan and 30 on the paid one. It does not cover pictures, which are in R2.

## Updates

A workflow in your copy of this repo can look for a new release each Monday and open a pull request for it. Nothing changes until you merge it, and merging deploys it if your repo is connected to Cloudflare. To turn it on:

1. The deploy button leaves the workflow out of your copy, so add it. In your repo on GitHub, choose **Add file > Create new file** and name it `.github/workflows/update.yml`. Paste in all of [the original](https://raw.githubusercontent.com/paulobrien/pobdeck/main/.github/workflows/update.yml) and commit it to `main`. If your repo already has that file, skip this.
2. Open **Settings > Actions > General**. Under **Workflow permissions**, choose **Allow GitHub Actions to create and approve pull requests**.
3. On the **Actions** tab, turn workflows on if GitHub asks, and run **Update** once to try it.

It keeps your own changes to the code and to `wrangler.jsonc`. If one clashes with the release, it changes nothing and says which file. It cannot update the workflow itself, so the pull request tells you when to copy that by hand. `npm run update` does the same on your computer, on a new branch, and is the way to do it on GitLab.

**Settings** shows the version you have at the bottom, with a link to all the releases. The pull request says whether the release changes the database. If it does, download your data first.

A page that was already open when a new version was deployed offers to refresh within a few minutes.

## Install it on a phone

Open your deck in the phone's browser and sign in first. Then:

- **iPhone or iPad:** choose **Share > Add to Home Screen**.
- **Android:** open Chrome's menu and choose **Add to Home screen** or **Install app**.

It opens in its own window, without the browser's bars, and may ask you to sign in once more. When your sign-in runs out, the deck shows a **Sign in** button. How long a sign-in lasts is the session duration of your Access application.

It needs a connection to open. If you lose it while writing a note, your words are kept on the phone until they can be saved.

## MCP tools

| Tool                 | What it does                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `deck_overview`      | Reads every dashboard, recent notes, tasks due soon, today's habits, tracked items, trash count, settings and theme |
| `dashboard_edit`     | Adds, renames or deletes a dashboard                                                                                |
| `search`             | Finds anything on the deck that contains the words given                                                            |
| `record_read`        | Reads the whole of one item that search found                                                                       |
| `widget_types`       | Lists the kinds of widget and the settings each takes, with advice on layout                                        |
| `widgets_add`        | Adds one or more widgets                                                                                            |
| `widget_update`      | Changes a widget's title, settings or look, or moves it to another dashboard                                        |
| `widget_delete`      | Moves a widget to the trash                                                                                         |
| `dashboard_arrange`  | Moves and resizes widgets, on the desktop or phone layout                                                           |
| `notes_list`         | Reads recent notes, one note with its blocks, or the titles, tags and templates of all of them                      |
| `notes_add`          | Adds a note, or a day's note, with an optional title, icon, cover, tags, template and the note it is inside         |
| `notes_update`       | Changes a note, all at once or single blocks of it, or moves it                                                     |
| `notes_organise`     | Tags, moves, orders, archives or deletes several notes at once, edits tags and sets templates                       |
| `tasks_list`         | Reads tasks, with the board's columns, the categories, counts and today's date                                      |
| `tasks_add`          | Adds one or more tasks                                                                                              |
| `tasks_update`       | Edits, moves, completes or reopens one or more tasks                                                                |
| `tasks_delete`       | Moves one or more tasks to the trash                                                                                |
| `task_column_edit`   | Adds, renames, moves or deletes a column of the board                                                               |
| `task_category_edit` | Adds, changes or deletes a category                                                                                 |
| `habits_list`        | Reads habits, with progress, streaks and recent check-ins                                                           |
| `habits_add`         | Adds a habit                                                                                                        |
| `habits_update`      | Edits or moves a habit                                                                                              |
| `habits_delete`      | Moves a habit to the trash                                                                                          |
| `habits_check_in`    | Records doing one or more habits, today or on earlier days                                                          |
| `tracker_list`       | Reads tracked items, by status or group, with counts                                                                |
| `tracker_save`       | Adds or updates up to 50 tracked items as one change                                                                |
| `tracker_delete`     | Moves a tracked item to the trash                                                                                   |
| `calendar_list`      | Reads what is on between two dates, from the owner's events and the calendars they follow                           |
| `events_edit`        | Adds, changes or deletes up to 30 of the owner's events as one change                                               |
| `images_list`        | Reads the names, descriptions and ids of images                                                                     |
| `image_edit`         | Adds an image from the web or as data, changes its words or deletes it                                              |
| `activity_list`      | Lists recent changes, who made them and whether they can be undone                                                  |
| `activity_get`       | Shows what one change replaced                                                                                      |
| `undo`               | Undoes one change, whoever made it                                                                                  |
| `trash_list`         | Lists deleted items                                                                                                 |
| `trash_restore`      | Puts a deleted item back                                                                                            |
| `settings_update`    | Sets the deck's name, theme, light or dark, the time zone and when a new day starts                                 |
| `themes_list`        | Lists the themes and their colours                                                                                  |
| `theme_edit`         | Adds, changes or deletes a custom theme. Its text must be readable                                                  |

The endpoint is `/mcp`, using streamable HTTP. `/mcp/read` offers only the tools that change nothing. Use it for an agent that should not edit the deck. It limits which tools the agent is given, but its sign-in would also work at `/mcp`, so it is not protection against an agent you do not trust.

The same goes for the few things only the page offers, such as deleting for good or emailing your agent. They are never given to agents as tools. But an agent that can write its own web requests, such as a coding agent, may be able to use its sign-in to make the ones the page makes. Only connect agents you would trust with the whole deck.

Every tool that writes takes `dryRun: true`, which checks the change and returns its result without saving. Ids in the result of a dry run are not kept. The page and the tools call the same commands, defined in `src/worker/commands` and in each folder of `src/modules`. To add your own widgets or tools, see [Modules](docs/modules.md).

Every write is logged with its state before and after, so it can be undone until the same item changes again. Editing and deleting need the version last read, and are refused if someone else has changed the item since.

Deleted items stay in the trash until you delete them for good under **History** on the page. That also removes every saved version of them, and cannot be undone. Agents are not given a tool for it. Cloudflare keeps its own [database backups](https://developers.cloudflare.com/d1/reference/time-travel/) for 7 days on the free plan or 30 on the paid one, so the text can still be recovered from those until they expire.

## How it is protected

A deployed deck serves only the setup guide until both secrets are set. After that, every request must carry an Access token with a valid signature, issuer and audience. The guide says which of these is wrong: a secret that is missing or malformed, the Audience tag of another application, another team's domain, or an address that Access does not cover.

The local sign-in lives in `src/worker/dev.ts`, which only the local server loads. `npm run check:bundle` fails if it reaches a build, and `npm run deploy` runs that check first.

## Work on the code

You need Node 22 or later.

```sh
npm install
npm run dev
```

Open http://localhost:5173. The local server signs you in as a made-up developer, and only answers on local addresses.

For something to look at, leave it running and add a made-up example from a second terminal:

```sh
npm run seed
```

To add a note as an agent would:

```sh
npm run try:mcp -- "Hello from an agent"
```

To check your changes:

```sh
npm run check
```

This checks migrations and types, runs the tests, builds the app and scans the build. Before you send a change, read [Contributing](CONTRIBUTING.md). The [module guide](docs/modules.md) and [how it works](docs/design.md) explain the code.

## Licence

[MIT](LICENSE)
