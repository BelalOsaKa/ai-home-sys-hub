# AI Home Sys — Team Research Hub

One place for the 6 of us to share research for the graduation project (AI smart home for disabled people).
Anything a member adds shows up for everyone at once, with an AI summary.

## What it does

- **Papers**: add a link and/or upload the PDF. The AI reads the PDF and writes a summary (TL;DR, method, data, results, use in our project, limitations).
- **Ideas**: feature proposals tagged by disability type, with votes and comments.
- **Notes & decisions**: meeting notes and changes to the plan.
- **Tasks**: who is researching what (To do / In progress / Done board).
- **Live updates**: new items, comments and status changes appear for everyone without refreshing, with a pop-up.
- **AI digest**: one click writes a summary of everything added in the last day, week or month.
- **Claude connector (MCP)**: every member gets a personal link so their own Claude can read the hub, catch up, summarize papers and add items.
- Works on phones (add it to the home screen like an app).

## How the AI is free

- **Inside the site**: Google Gemini free tier. Create a key at https://aistudio.google.com (Get API key) and put it in `GEMINI_API_KEY`. Without a key the site still works; summaries are just off.
- **Through Claude**: the MCP connector runs on each member's own Claude, so it costs the hub nothing. Claude can also *write* summaries into the hub (`save_summary`, `save_digest`), so the team gets summaries even with no Gemini key.

## Stack

Node.js + Express, Postgres on Neon (free), hosted on Render (free), plain HTML/CSS/JS frontend (no build step), MCP via `@modelcontextprotocol/sdk`.

```
server.js    routes, login, live updates (Server-Sent Events)
service.js   shared logic used by the website and the MCP server
mcp.js       MCP server for Claude (/mcp?key=...)
ai.js        Gemini summaries + digest
db.js        database connection + tables (created automatically)
public/      the website
seed/        the first 6 papers with summaries
```

## Run it on your PC

```bash
npm install
cp .env.example .env     # then fill in DATABASE_URL, JWT_SECRET, TEAM_INVITE_CODE
npm run dev              # http://localhost:3000
```

## Deploy (Render)

1. Push this folder to a GitHub repository.
2. On Render: New → Web Service → pick the repo. Runtime Node, build `npm install`, start `npm start`, plan Free, region Frankfurt.
3. Environment variables: `DATABASE_URL`, `JWT_SECRET`, `TEAM_INVITE_CODE`, `NODE_ENV=production`, and optionally `GEMINI_API_KEY` and `PUBLIC_URL`.
4. Every push to GitHub redeploys automatically.

The free Render plan sleeps after ~15 minutes without visitors; the first visit after that takes about a minute to wake it up.

## First use

1. The first person to sign up becomes the admin.
2. Share the site link and the invite code with the team.
3. Each member: Team & Claude page → copy your connector link → in Claude, add a custom connector with that link.

Example things to ask Claude once connected:
- "What did the team add to the hub this week?"
- "Summarize the papers that don't have a summary yet and save the summaries."
- "Write a digest of the last 7 days and publish it."
- "Add an idea: voice control in Egyptian Arabic for blind users, tag it visual."

## MCP tools

`whats_new`, `search_hub`, `get_item` (includes PDF text), `add_item`, `update_item`, `add_comment`,
`items_needing_summary`, `save_summary`, `save_digest`, `list_members`.

## Next: 3D house simulation

The plan is to add a 3D house page (Three.js) to this same site to simulate sensors, cameras and devices before building hardware.
