# Modules

A module is a folder in `src/modules`. Adding one needs no changes elsewhere: the build finds it.

| File               | Purpose                                                                                                                                                                                                                                                                    |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `module.ts`        | Runs in the Worker. Declares record types, commands, widget types and an optional summary for `deck_overview`.                                                                                                                                                             |
| `ui.tsx`           | Runs in the browser. Exports a component for each widget type, and optionally a `screen`, `results`, `quickAdd`, `editors`, `linkTargets`, `ownTitle` and the [shared abilities](#abilities-other-modules-can-use) below. The contract is `ModuleUi` in `src/app/deck.ts`. |
| `migrations/*.sql` | Creates the module's tables. Optional.                                                                                                                                                                                                                                     |

`src/modules/deck` has widgets only. `src/modules/notes` has its own records and commands too. `src/modules/tasks`, `src/modules/habits`, `src/modules/tracker`, `src/modules/calendar` and `src/modules/images` also have a screen. Browser files must end in `.tsx`, because the Worker's type check includes every `.ts` file in a module. The contract is `DeckModule` in `src/worker/modules.ts`.

## Commands

Each command becomes both a web API route and an MCP tool. A write puts its changes in the draft it is given. The core then saves them with their history, so undo, trash and dry runs work without further code. `search` covers the text in every record type.

## Records

Give each record type a table with the same columns as `notes` in `migrations/0002_history.sql`, and list the type in `recordTypes`. Set `belongsTo` if a record is part of another, so permanently deleting that one deletes it too. Add `checkRestore` if a record can have nowhere to go back to, or if there is a limit on how many a deck holds. It is given everything that is coming back, so that undoing a change to 50 records reads the database once. `checkRoom` does the counting. Add `checkTrash` if some records must stay, such as the last dashboard, and `nested` if records of a type can be inside each other, so that undo cannot make a loop. List the paths of ids and other values that are not content in `notSearched`.

D1 limits how many queries one request can make, to 50 on the free plan. A [batch counts as one](https://developers.cloudflare.com/d1/platform/limits/). Read several records with `findRecords`, not one at a time. `arrange` changes the order of records that have an `order`.

For a record with a file, set `hasFile` on its type and call `draft.attach` when creating it. The file is served at `/files/<table>/<id>`, and is deleted when the record is deleted for good. Set `maxBytes` on the command if the page sends more than 64 KB.

To keep the list of tools short, use one command with an `action` for adding, changing and deleting. `editTarget` and `needTarget` in `src/worker/commands/edit.ts` help with that. Use `orNull` for a value that can be none, because some agents send an empty string.

Set `ownerOnly` on a type that agents must not change, even with undo or restore. A command made with `definePageOnly` is never offered to agents. Use it only where an agent having the power would be a danger, as with permanent deletion.

## Widgets

A widget type's settings are a Zod schema. It checks what agents send, tells them what is allowed, and generates the edit form. For the form to work:

- use text, number, true or false, a choice, or a list of objects made of those
- give every field a title with `.meta({ title: '…' })`
- give every field a default unless it is required

A choice can name its options with `labels` in `.meta()`. A text field can offer things from the deck with `optionsFrom: { command, list }`, which names a read command and the list in its result. For anything else, name one of the module's own inputs with `editor`, and export it in `editors`. The deck module has one called `icon`, which takes a built-in icon or an emoji.

A widget is as tall as its content unless someone chooses a height. Set `fills: true` on a type that takes up whatever height it is given, such as a chart. Set `style` if the type looks best without a box, or in a coloured one. A component can ask to be left out of the page, for example when a filter leaves it empty, by rendering an element with `data-hides-widget`. It still shows while the dashboard is being edited. The dashboard shows the title and icon. To draw them in the component instead, for example to add a count, list the type in `ownTitle` and use `Heading` from `src/app/icons.tsx`. For a figure, use `Stat` from `src/app/stat.tsx`. Icons come from Lucide, and `src/shared/icons.ts` lists those that a widget can have.

Classes that start with `pds-` have the same names and values as in the design system, and live in `src/styles/components.css`. Anything else starts with `deck-`.

A widget component reads its module's data with `useCommand`, which runs again whenever the deck changes.

## Shared form parts

For text with formatting, show it with `Markdown` from `src/app/markdown.tsx` and edit it with `MarkdownInput` from `src/app/markdown-input.tsx`, or for longer text with `RichTextInput` from `src/app/rich-text-input.tsx`. In a widget's settings, use `editor: 'markdown'`. Add `MARKDOWN` from `src/shared/markdown.ts` to the description that agents read. Never turn it into HTML: `Markdown` makes elements, so nothing an agent wrote can run.

`src/app/fields.tsx` has a labelled field, a weekday picker and colour names. Give an element `data-colour` with a name from `src/shared/colours.ts`, and use `--deck-colour` in its styles. Teal, violet and pink are for telling groups apart. Blue, green, amber and red also mean a status.

## Screens

A `screen` has a name, a title and a component. It is linked beside the dashboards and shown at `#/name`. The component gets whatever follows the name as `path`. Set `wide` for a screen that fills the window. `useDeck().today` is the owner's date, and changes when their day does. In a command, use `readToday`.

## Search palette

`results` says how to open each of the module's record types from search: a label, and a dialog that gets an `id`. Load the record with `LoadRecord` from `src/app/record.tsx`. Give an `address` instead if the record has a page of its own. Search leaves out types that are not listed. `quickAdd` adds something from the text typed in the palette. `scheduled` in `module.ts` runs every ten minutes with nobody signed in. If it changes what the page shows without an entry in the activity log, as reading a calendar does, `changeMarker` gives the page something that differs, so it knows to load again. `companion` on a record type names a table for what its history must not keep, such as a secret, and permanent deletion clears it. `linkTargets` lists what the text editor can link to, by title and address, such as `#/notes/<id>`. Its optional `create` adds one that does not exist yet.

## Abilities other modules can use

Modules do not import each other. One that can do something useful to others exports it in `ui.tsx`, and the rest find it through `src/app/modules.ts`:

| Name          | What it does                                                   | Provided by |
| ------------- | -------------------------------------------------------------- | ----------- |
| `addPicture`  | Stores a picture and gives its address                         | Pictures    |
| `makeTask`    | Adds a task and gives its address                              | Tasks       |
| `dayPage`     | The address of a page about one date, linked from the calendar | Notes       |
| `exportFiles` | Turns the module's records into files for **Download my data** | Notes       |

## Migrations

Write them in the module's `migrations` folder, then run `npm run db:gather`. This copies each into the main `migrations` folder with the next number. `npm run dev` does it too. Commit both files.

Once a migration is committed, add a new one instead of changing it. The build fails if a copy no longer matches its source.

## Not in the contract yet

Module settings and switching a module off. Tasks needed neither, because its columns and categories are records.
