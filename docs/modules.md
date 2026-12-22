# Modules

A module is a folder in `src/modules`. Adding one needs no changes elsewhere: the build finds it.

| File | Purpose |
| --- | --- |
| `module.ts` | Runs in the Worker. Declares record types, commands, widget types and an optional summary for `deck_overview`. |
| `ui.tsx` | Runs in the browser. Exports a component for each widget type. |
| `migrations/*.sql` | Creates the module's tables. Optional. |

`src/modules/deck` has widgets only. `src/modules/notes` has its own records and commands too. The contract is `DeckModule` in `src/worker/modules.ts`.

## Commands

Each command becomes both a web API route and an MCP tool. A write puts its changes in the draft it is given. The core then saves them with their history, so undo, trash and dry runs work without further code. `search` covers the text in every record type.

## Records

Give each record type a table with the same columns as `notes` in `migrations/0002_history.sql`, and list the type in `recordTypes`. Set `belongsTo` if a record is part of another, so permanently deleting that one deletes it too. Add `checkRestore` if a record can have nowhere to go back to.

## Widgets

A widget type's settings are a Zod schema. It checks what agents send, tells them what is allowed, and generates the edit form. For the form to work:

- use text, number, true or false, a choice, or a list of objects made of those
- give every field a title with `.meta({ title: '…' })`
- give every field a default unless it is required

A widget component reads its module's data with `useCommand`, which runs again whenever the deck changes.

## Migrations

Write them in the module's `migrations` folder, then run `npm run db:gather`. This copies each into the main `migrations` folder with the next number. `npm run dev` does it too. Commit both files.

Once a migration is committed, add a new one instead of changing it. The build fails if a copy no longer matches its source.

## Not in the contract yet

Module settings, full-page screens and switching a module off. They will be added with Tasks, the first module that needs them.
