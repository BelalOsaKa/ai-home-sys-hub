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

Node.js + Express, Postgres on Neon (free), hosted on Vercel (free), plain HTML/CSS/JS frontend (no build step), MCP via `@modelcontextprotocol/sdk`.

```
server.js    routes, login, live updates (Server-Sent Events + polling)
api/index.js Vercel entry point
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

## Deploy (Vercel, free, no card)

1. Push this folder to GitHub.
2. On vercel.com (sign in with GitHub): Add New → Project → import the repo. Framework preset: Other. Leave build settings empty (`vercel.json` handles them).
3. Environment variables: paste the contents of your `.env` (`DATABASE_URL`, `JWT_SECRET`, `TEAM_INVITE_CODE`, optional `GEMINI_API_KEY`).
4. Deploy. Every push to GitHub redeploys automatically.

On Vercel the site checks for updates every ~6 seconds (serverless can't hold a live connection), and PDF uploads are limited to 4 MB.
Running it on a normal server (`npm start`) gives instant push updates and 20 MB uploads.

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

## 3D house simulator (`/sim.html`)

A virtual one-floor apartment (Three.js) to try the smart home before building hardware.

- **Control**: switch devices by click, typed or voice commands (English + Egyptian Arabic, Chrome/Edge for voice).
- **Resident**: walks a daily routine; motion, door and bed sensors fire as he passes. Click a room to send him there.
- **Scenarios**: fall, fire, gas leak, water leak, panic button, missed morning routine, night bathroom trip, doorbell. Orange log lines show design gaps (e.g. no camera covers the spot where he fell).
- **Profiles**: wheelchair, blind, deaf, speech impairment, elderly. Each changes how the house responds (speech vs flashing lights, voice vs big buttons).
- **Rules**: "when X happens, do Y" automations, editable.
- **Edit house**: add, move (drag), edit and remove any sensor or device. "Save for the team" stores the layout in the database so everyone sees the same house.

Files: `public/sim.html`, `public/sim/` (main.js, house.js = floor plan, catalog.js = device types, profiles, default layout and rules), `public/vendor/three-bundle.js` (Three.js 0.187, MIT).
