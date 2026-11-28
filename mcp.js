// MCP server: lets each member's Claude read and add to the hub.
// Connect URL: https://<your-site>/mcp?key=<personal key>  (shown on the "Connect Claude" page)
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { z } = require('zod');
const { q } = require('./db');
const svc = require('./service');
const { FEATURE_IDS } = require('./features');
const featEnum = z.enum(FEATURE_IDS);

const typeEnum = z.enum(['paper', 'idea', 'note', 'task']);
const disEnum = z.enum(['mobility', 'visual', 'hearing', 'speech', 'cognitive', 'elderly', 'all']);

const day = (d) => new Date(d).toISOString().slice(0, 16).replace('T', ' ');
const text = (t) => ({ content: [{ type: 'text', text: t }] });

function fmtItem(i, full = false) {
  const meta = [
    `#${i.id} [${i.type}] ${i.title}`,
    `by ${i.author_name || 'imported'} · updated ${day(i.updated_at)}${i.status ? ` · status: ${i.status}` : ''}` +
      `${i.assignee_name ? ` · assigned: ${i.assignee_name}` : ''}${i.votes ? ` · votes: ${i.votes}` : ''}` +
      `${i.comment_count ? ` · comments: ${i.comment_count}` : ''}`,
  ];
  if (i.url) meta.push(`link: ${i.url}`);
  if (i.file_name) meta.push(`file: ${i.file_name}`);
  if (i.tags?.length) meta.push(`tags: ${i.tags.join(', ')}`);
  if (i.disabilities?.length) meta.push(`disabilities: ${i.disabilities.join(', ')}`);
  if (i.features?.length) meta.push(`smart home features: ${i.features.join(', ')}`);
  const body = full ? i.body : (i.body || '').slice(0, 300);
  if (body) meta.push(`text: ${body}`);
  if (i.ai_summary) meta.push(`AI summary:\n${full ? i.ai_summary : i.ai_summary.slice(0, 500)}`);
  else meta.push('AI summary: (none yet)');
  return meta.join('\n');
}

function buildServer(user) {
  const server = new McpServer({ name: 'ai-home-sys-hub', version: '1.0.0' }, {
    instructions: 'Team research hub for the AI Smart Home for Disabled People graduation project (6 E-JUST students). ' +
      'Use whats_new to catch up, search_hub to find things, get_item for details (includes paper text), and add_item/add_comment to contribute. ' +
      `You are acting as team member "${user.name}". When summarizing for the team, you can save summaries with save_summary or save_digest.`,
  });

  server.registerTool('whats_new', {
    title: 'What is new in the hub',
    description: 'Everything the team added or changed in the last N days (items, comments). Use this to catch up or write a digest.',
    inputSchema: { days: z.number().int().min(1).max(90).default(7).describe('How many days back') },
  }, async ({ days }) => {
    const { days: d, items, comments } = await svc.changesSince(days);
    const parts = [`Changes in the last ${d} day(s): ${items.length} items, ${comments.length} comments.`, ''];
    items.forEach((i) => parts.push(fmtItem(i), ''));
    if (comments.length) {
      parts.push('Comments:');
      comments.forEach((c) => parts.push(`- ${day(c.created_at)} ${c.author_name} on #${c.item_id} "${c.item_title}": ${c.body}`));
    }
    return text(parts.join('\n'));
  });

  server.registerTool('search_hub', {
    title: 'Search the hub',
    description: 'Search papers, ideas, notes and tasks by keyword, with optional filters.',
    inputSchema: {
      query: z.string().optional().describe('Keyword(s) to look for in title, text, tags and AI summary'),
      type: typeEnum.optional(),
      disability: disEnum.optional(),
      feature: featEnum.optional().describe(`Smart home feature: ${FEATURE_IDS.join(', ')}`),
      status: z.string().optional(),
      limit: z.number().int().min(1).max(100).default(30),
    },
  }, async ({ query, type, disability, feature, status, limit }) => {
    const rows = await svc.listItems({ search: query, type, disability, feature, status, limit });
    return text(rows.length ? rows.map((i) => fmtItem(i)).join('\n\n') : 'No matching items.');
  });

  server.registerTool('get_item', {
    title: 'Get one item',
    description: 'Full details of an item: text, AI summary, comments, and (for uploaded PDFs) the extracted paper text.',
    inputSchema: {
      id: z.number().int(),
      include_paper_text: z.boolean().default(true).describe('Include up to 40k characters of the uploaded PDF text'),
    },
  }, async ({ id, include_paper_text }) => {
    const i = await svc.getItem(id, user.id);
    const parts = [fmtItem(i, true)];
    if (i.comments.length) {
      parts.push('', 'Comments:');
      i.comments.forEach((c) => parts.push(`- ${day(c.created_at)} ${c.author_name}: ${c.body}`));
    }
    if (include_paper_text && i.file_name) {
      const f = await q(`SELECT extracted_text FROM files WHERE item_id=$1`, [id]);
      if (f.rows[0]?.extracted_text) parts.push('', 'Paper text:', f.rows[0].extracted_text.slice(0, 40000));
    }
    return text(parts.join('\n'));
  });

  server.registerTool('add_item', {
    title: 'Add to the hub',
    description: 'Add a research paper (by link), idea, note/decision, or task. It appears instantly for every member.',
    inputSchema: {
      type: typeEnum,
      title: z.string().min(1),
      body: z.string().default('').describe('Description, notes, or why it matters'),
      url: z.string().url().optional(),
      tags: z.array(z.string()).optional(),
      disabilities: z.array(disEnum).optional(),
      features: z.array(featEnum).optional().describe('Smart home features this item is about'),
      status: z.string().optional().describe('paper: to-read|read|key · idea: proposed|discussing|accepted|rejected · task: todo|doing|done'),
      assignee_name: z.string().optional().describe('Task assignee (member name)'),
    },
  }, async (args) => {
    const data = { ...args };
    if (args.assignee_name) {
      const m = await q(`SELECT id FROM users WHERE name ILIKE $1 LIMIT 1`, [`%${args.assignee_name}%`]);
      data.assignee_id = m.rows[0]?.id || null;
    }
    const i = await svc.createItem(user, data);
    return text(`Added:\n${fmtItem(i)}`);
  });

  server.registerTool('update_item', {
    title: 'Update an item',
    description: 'Change an item (e.g. move a task to done, accept an idea, edit text). Only send the fields to change.',
    inputSchema: {
      id: z.number().int(),
      title: z.string().optional(),
      body: z.string().optional(),
      url: z.string().url().optional(),
      tags: z.array(z.string()).optional(),
      disabilities: z.array(disEnum).optional(),
      features: z.array(featEnum).optional(),
      status: z.string().optional(),
    },
  }, async ({ id, ...rest }) => {
    const data = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    const i = await svc.updateItem(user, id, data);
    return text(`Updated:\n${fmtItem(i)}`);
  });

  server.registerTool('add_comment', {
    title: 'Comment on an item',
    description: 'Post a comment on a paper, idea, note or task.',
    inputSchema: { id: z.number().int(), comment: z.string().min(1) },
  }, async ({ id, comment }) => {
    await svc.addComment(user, id, comment);
    return text(`Comment posted on #${id}.`);
  });

  server.registerTool('items_needing_summary', {
    title: 'Items without an AI summary',
    description: 'List items that have no AI summary yet, so you can read them (get_item) and write one with save_summary.',
    inputSchema: { limit: z.number().int().min(1).max(50).default(10) },
  }, async ({ limit }) => {
    const { rows } = await q(`SELECT id, type, title FROM items WHERE ai_summary IS NULL ORDER BY created_at DESC LIMIT $1`, [limit]);
    return text(rows.length ? rows.map((r) => `#${r.id} [${r.type}] ${r.title}`).join('\n') : 'Every item has a summary.');
  });

  server.registerTool('save_summary', {
    title: 'Save an AI summary on an item',
    description: 'Store a summary you wrote on an item so the whole team sees it. For papers use: **TL;DR**, **Method**, **Data**, **Results**, **Use in our project**, **Limitations**.',
    inputSchema: { id: z.number().int(), summary: z.string().min(20) },
  }, async ({ id, summary }) => {
    const r = await q(`UPDATE items SET ai_summary=$2, ai_status='done' WHERE id=$1 RETURNING title`, [id, summary]);
    if (!r.rowCount) return text(`Item #${id} not found.`);
    svc.bus.emit('event', { event: 'item', itemId: id, action: 'ai', by: user.name });
    return text(`Summary saved on #${id} "${r.rows[0].title}".`);
  });

  server.registerTool('save_digest', {
    title: 'Publish a team digest',
    description: 'Publish a digest (e.g. weekly summary of whats_new) to the hub Digest page.',
    inputSchema: { days: z.number().int().min(1).max(90), content: z.string().min(20) },
  }, async ({ days, content }) => {
    await q(`INSERT INTO digests(days,content,created_by) VALUES($1,$2,$3)`, [days, content, user.id]);
    svc.bus.emit('event', { event: 'digest', by: user.name });
    return text('Digest published.');
  });

  server.registerTool('list_members', {
    title: 'Team members',
    description: 'The team members, how much each has added, and their open tasks.',
    inputSchema: {},
  }, async () => {
    const m = await svc.members();
    return text(m.map((x) => `- ${x.name} (${x.role}): ${x.items} items, ${x.open_tasks} open tasks`).join('\n'));
  });

  return server;
}

function mountMcp(app) {
  const handler = async (req, res) => {
    try {
      const key = req.query.key || (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      const { rows } = key ? await q(`SELECT * FROM users WHERE api_key=$1`, [key]) : { rows: [] };
      if (!rows[0]) {
        return res.status(401).json({ jsonrpc: '2.0', error: { code: -32001, message: 'Invalid or missing hub key' }, id: null });
      }
      if (req.method !== 'POST') {
        return res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null });
      }
      const server = buildServer(rows[0]);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on('close', () => { transport.close(); server.close(); });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (e) {
      console.error('MCP error', e);
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
    }
  };
  app.all('/mcp', handler);
}

module.exports = { mountMcp };
