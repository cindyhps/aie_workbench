# AIE Workbench

**Version 0.4.1** · runs on your own computer only

A personal dashboard for engineers who work with AI coding tools. It puts your day in one place: today's meetings, your tasks, the pull requests you are waiting on, a daily work journal, and your Claude Code skills.

It only reads tools you already use (GitHub, Claude Code, your calendar and journal). Nothing is uploaded, and it stores no passwords or tokens.

> The screenshots below use made-up demo data.

![Recent page: greeting, today's agenda and the next meeting](docs/screenshots/recent.png)

## What's inside

| Page           | What it is for                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------ |
| **Recent**     | Start of the day: your meetings with a Join button, where you left off yesterday, and today's focus.   |
| **Develop**    | A task board, your pull requests drawn as a tree (which PR waits on which), and a history per project. |
| **Skills**     | Every Claude Code skill you have installed, grouped by topic, and how often you use each one.          |
| **Updates**    | Your daily journal as a calendar. One click drafts today's entry or a weekly summary.                  |
| **Connectors** | Whether your linked accounts (GitHub, Google Calendar, Drive) are still connected.                     |

Light and dark themes are included, and every page works on a phone.

| Task board                                                                 | Pull request tree (dark theme)                                                |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| ![Kanban board with tasks per project](docs/screenshots/develop-board.png) | ![Stacked pull requests with review status](docs/screenshots/develop-prs.png) |

| Daily journal and weekly report                                                 | Skills (dark theme)                                                |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| ![Journal calendar with daily and weekly buttons](docs/screenshots/updates.png) | ![Installed skills with usage counts](docs/screenshots/skills.png) |

<p align="center"><img src="docs/screenshots/mobile.png" alt="Recent page on a phone" width="260"></p>

## Tech stack

- **Next.js 16 + React 19**, written in **TypeScript**: one app for both the pages and the small local API behind them.
- **SQLite** built into Node.js 24: saves the board, focus list, and history. Nothing extra to install.
- **GitHub CLI (`gh`)** for pull requests, and the **Claude Code CLI** for skills and sessions. Both use your own sign-in.
- Plain CSS, **Lucide** icons, the **DM Sans** and **IBM Plex Mono** fonts, and **Prettier** for formatting.

## Getting started

You need **Node.js 24 or newer** and the **GitHub CLI** signed in (`gh auth login`). Claude Code is optional: without it, the Skills page and the journal buttons stay empty.

```sh
git clone https://github.com/cindyhps/aie_workbench.git
cd aie_workbench
npm ci
npm run dev
```

Open http://127.0.0.1:3000. The first run creates two personal settings files, and git ignores both:

- **`config/workbench.json`**: you and your projects (example below).
- **`.env.local`**: optional folders and timings. Every setting has a default; [.env.example](.env.example) explains each one.

```jsonc
{
  "user": { "name": "Ada Lovelace", "greetingName": "Ada" },
  "journal": {
    "calendarFrom": "2026-01", // months shown in the journal calendar
    "calendarTo": "2026-12",
    "leavePattern": "leave|sick", // journal labels that mean a day off
    "placePattern": "^(home|office)$", // journal labels that name where you worked
  },
  "projects": [
    {
      "id": "billing", // short id, no spaces
      "name": "Billing Agent",
      "short": "Billing", // label on small tags
      "repo": "your-org/agents", // the GitHub repository
      "match": "billing", // optional: picks this project's PRs when several projects share one repository
      "history": "billing|invoice", // words that link your sessions and journal lines to this project
      "description": "What the project is about.",
      "brief": "Where to start when you pick it up again.",
    },
  ],
}
```

Save the file, reload the page, and your projects appear. Later you can also add one with the **+** button next to the project picker on the Develop page, which writes the same file (a production build shows it after a rebuild). Linux and macOS are supported; Windows is not tested.

## Privacy and safety

- The app only answers your own computer (`localhost`). Other devices on the network and other websites cannot reach it.
- It never stores passwords or tokens. GitHub and Google access come from the tools you already signed in to.
- Your journal, board, and settings stay in local files, outside the repository.
- The journal buttons run Claude Code with read-only access to your sources. They only write to the local journal and report files, and never post, send email, or edit your Google Docs.
- **Explain flow** runs Claude Code with only `gh pr view` / `gh pr diff` for that one PR, the Excalidraw canvas, and writes inside the diagram folder. It never comments on or changes the PR.

## For developers

<details>
<summary>Commands, folders, and where data is kept</summary>

**Commands**

| Command                           | Does                               |
| --------------------------------- | ---------------------------------- |
| `npm run dev`                     | Start the app with live reload     |
| `npm run build && npm start`      | Production build                   |
| `npm run typecheck`               | Check the TypeScript               |
| `npm run format` / `format:check` | Format the code / check formatting |

**Folders**

```
app/          Pages, styles (one CSS file per area), and the /api routes
components/   One folder per page (recent, develop, skills, updates, connectors), plus shared ui/ and shell/
lib/shared/   Logic used by both the browser and the server (PR stacks, dates, markdown)
lib/client/   Browser side: API calls and saved view choices
lib/server/   Local services: journal, GitHub, sessions, skills, SQLite
config/       workbench.example.json (committed) → workbench.json (yours)
docs/         Screenshots for this README
```

To add a page, add it to `VIEWS` in [components/shell/views.ts](components/shell/views.ts) and render it in [components/workbench.tsx](components/workbench.tsx). Connectors are listed in [lib/server/connectors.ts](lib/server/connectors.ts), and colours in [app/styles/tokens.css](app/styles/tokens.css).

**Where data is kept** (default `~/.local/share/aie-workbench`, change it with `WORKBENCH_DATA_DIR`)

- `journal/YYYY-MM-DD.md`: one journal entry per day, written by the `daily-update` skill.
- `weekly/`: weekly reports from the `weekly-report` skill.
- `calendar/events.json`: the calendar cache.
- `workbench.sqlite`: board, focus list, PR checkpoints, PR status history, skill usage, button runs, and connector checks.

**Journal buttons** on the Updates page run your Claude Code skills in the background:

| Button          | Runs                                                                           |
| --------------- | ------------------------------------------------------------------------------ |
| **Sync**        | Imports the journal document and calendar (`scheduled-sync.sh pull`)           |
| **Draft today** | Drafts today's entry with the `daily-update` skill (`scheduled-sync.sh today`) |
| **Summarize**   | Writes this week's report (Sunday to Saturday) with the `weekly-report` skill  |

The script path is set by `WORKBENCH_SYNC_SCRIPT`. **Show file** opens the report in your file manager. When today's entry was already written in the journal document, **Draft today** keeps every line of it and adds only what is missing; the next Sync keeps that version until the document's text for the day changes.

**Explain flow** (Develop → Task context, under Review PR) writes a step-by-step explainer of the selected PR, with an Excalidraw diagram whose numbered boxes match the steps. It needs the [Excalidraw MCP server](https://github.com/yctimlin/mcp_excalidraw) registered in Claude Code as `excalidraw`, with its canvas running. Results are saved in `WORKBENCH_FLOW_DIR` (default `~/Documents/diagrams/pr-flows`, which must sit inside the server's `EXCALIDRAW_EXPORT_DIR`); the canvas URL is `WORKBENCH_EXCALIDRAW_URL`.

**Other** in the Develop project picker holds work outside your configured projects: board cards you file under Other, and the sessions and journal lines no project matches. It has no pull requests. The ids `other` and `all` are reserved in `config/workbench.json`.

**Security details**: every `/api` route checks that the request is for `localhost`, and write routes also require a same-origin `Origin` header. The server binds to `127.0.0.1`, and outside tools run through `execFile` with argument lists, never a shell.

</details>

## Changelog

**Unreleased**

- Develop: **Explain flow** in Task context writes a step-by-step explainer of a PR (before and after, numbered steps with where, what, and why, and what to check) with a matching Excalidraw diagram.
- Develop: an **Other** project for board cards and history outside your configured projects.
- Develop: a **+** button next to the project picker adds a project (name, repository, PR and history keywords, description) to `config/workbench.json`.
- Kanban: Google Docs, Sheets, Slides, Drive, and Chat links show the app's icon and the file's name.
- Kanban: the priority badge sits in each card's top-right corner at the same width for every level.
- The browser tab shows the Workbench logo as its icon.
- Task context is as tall as the pull request list beside it, with tighter text instead of a scrollbar.
- Connectors: Gmail removed; nothing in Workbench sends email (the weekly report is text to copy).
- Updates: an entry extended by **Draft today** on top of the journal document says so on its card.
- Updates: **Copy** puts the entry on the clipboard as rich text, so it pastes into Google Docs as a heading and nested bullets instead of raw Markdown; the plain-text copy has no Markdown either.
- Updates: a journal link whose text contains a URL no longer renders a link inside a link (a hydration error).

**0.4.1**

- Shorter text on the Daily update and Weekly report cards.
- Develop: tree dots no longer show through the pinned headers while scrolling.
- The weekly report reads the GitHub owner from your first project instead of a fixed organisation.
- README rewritten in plain language, with screenshots from demo data.

**0.4.0**

- Updates: **Sync** imports the journal document and calendar, **Draft today** drafts today's entry, and **Summarize** writes the Sunday to Saturday weekly report, with **Show file** to open it.

**0.3.0**

- Board, focus list, and PR checkpoints saved in SQLite instead of the browser, with a change history.
- PR status history, skill usage trends, and public holidays in the journal calendar.

**0.2.0**

- Light and dark themes, one project picker for the whole Develop page, and a scrollable PR map.

**0.1.0**

- First version: Recent, Develop, Skills, Updates, and Connectors.
