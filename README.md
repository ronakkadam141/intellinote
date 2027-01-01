# IntelliNote

A collaborative study workspace: write notes together in real time and use AI on the exact text or image you are reading.

**[Live demo](https://intellinote-five.vercel.app)**

![Editor with an AI summary and a second user](screenshots/editor.png)

## Features

- **Real-time editing** with live cursors and presence
- **AI on selected text:** summarize, explain simply, improve writing, turn into bullets, make a quiz
- **AI on images:** explain diagrams, extract study notes, identify concepts
- **Rich notes:** tables, LaTeX formulas, math symbols and images
- **Workspaces** with nested folders, drag to move, archive and restore
- **Roles:** owner, editor and viewer, enforced on the server

![Workspace with folders and notes](screenshots/workspace.png)

## Architecture

```mermaid
flowchart LR
  UI["Next.js and Tiptap<br/>(Vercel)"]
  API["Express REST API<br/>(Render)"]
  WS["Yjs WebSocket server<br/>(same process)"]
  DB[(MongoDB Atlas)]
  UI -- "REST + JWT" --> API
  UI -- "WebSocket + one-time ticket" --> WS
  API --> DB
  WS --> DB
  API --> Gemini[Gemini API]
  API --> Cloudinary
```

## Security

- The browser cannot send headers on a WebSocket, so it first requests a **single-use ticket** that expires in 30 seconds. A bad ticket is refused before the socket opens.
- **Viewers cannot write**, even with a hand-crafted WebSocket message.
- **Downgrading or removing a member** cancels their unused tickets and disconnects open sessions.
- Image AI only fetches uploads from this app's Cloudinary account, which prevents server-side request forgery.

Ticket handling, viewer writes and role downgrades are covered by [automated tests](backend/test/ws-roles.test.js).

## Performance

Measured against the deployed app in December 2026. Details are in [BENCHMARKS.md](BENCHMARKS.md).

| Edit delivery, simulated clients | p50 | p95 |
|---|---|---|
| 2 | 100 ms | 133 ms |
| 10 | 120 ms | 177 ms |
| 25 | 128 ms | 140 ms |

One writer, all clients on one machine, 100 edits per run, none lost.

AI summaries: **1.6 s median, 5.5 s p95, 0 failures** in 50 sequential requests with one short paragraph.

## Run it locally

You need Node.js 22 or later, pnpm, a MongoDB database, a Gemini API key and a Cloudinary account.

```bash
git clone https://github.com/ronakkadam141/intellinote.git
cd intellinote

cd backend
cp .env.example .env   # fill in the values
npm install
npm run dev

# in a second terminal
cd frontend
cp .env.example .env.local
pnpm install
pnpm dev
```

Open http://localhost:3000.

## Tests

The role tests run against a running server and need an owner and a viewer account in the same workspace. Set `API`, `WORKSPACE_ID`, `DOC_ID`, `OWNER_TOKEN` and `VIEWER_TOKEN`, then run:

```bash
cd backend
npm test
```

## Known limitations

- Tickets and live rooms are held in memory, so the backend runs as a single instance. Scaling out would need shared state such as Redis.
- AI actions do not yet read formulas inside the selected text.
- Email addresses are not verified at sign-up.
