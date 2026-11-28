// AI Home Sys — Team Research Hub
require('./env');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const { q, migrate } = require('./db');
const svc = require('./service');
const ai = require('./ai');
const { mountMcp } = require('./mcp');
const { publicFeatures } = require('./features');

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || (() => {
  console.warn('JWT_SECRET not set — using a random one (everyone is logged out on restart).');
  return crypto.randomBytes(32).toString('hex');
})();
const INVITE_CODE = process.env.TEAM_INVITE_CODE || '';
const SERVERLESS = Boolean(process.env.VERCEL);
// Vercel limits request bodies to ~4.5 MB, so uploads are capped lower there
const MAX_FILE_MB = Number(process.env.MAX_FILE_MB || (SERVERLESS ? 4 : 20));
const COLORS = ['#6366f1', '#ec4899', '#10b981', '#f59e0b', '#06b6d4', '#ef4444', '#8b5cf6', '#84cc16'];

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Create tables once per server start (on Vercel: once per cold start)
let ready;
app.use((req, res, next) => {
  ready = ready || migrate();
  ready.then(() => next(), (e) => { ready = null; console.error('Database setup failed:', e.message); res.status(500).json({ error: 'Database unavailable' }); });
});
app.use(cookieParser());
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_MB * 1024 * 1024 } });

const newApiKey = () => 'hub_' + crypto.randomBytes(24).toString('hex');
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, color: u.color });

function setSession(res, user) {
  const token = jwt.sign({ uid: user.id }, JWT_SECRET, { expiresIn: '30d' });
  res.cookie('token', token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 30 * 864e5,
  });
}

async function auth(req, res, next) {
  try {
    const { uid } = jwt.verify(req.cookies.token || '', JWT_SECRET);
    const { rows } = await q(`SELECT * FROM users WHERE id=$1`, [uid]);
    if (!rows[0]) throw new Error('no user');
    req.user = rows[0];
    next();
  } catch {
    res.status(401).json({ error: 'Please log in' });
  }
}

const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((e) => {
  if (!e.status) console.error(e);
  res.status(e.status || 500).json({ error: e.status ? e.message : 'Server error' });
});

// ---------- Auth ----------
app.get('/api/setup', wrap(async (req, res) => {
  const { rows } = await q(`SELECT count(*)::int AS n FROM users`);
  res.json({ hasUsers: rows[0].n > 0, inviteRequired: Boolean(INVITE_CODE), ai: ai.enabled(), live: !SERVERLESS, maxFileMb: MAX_FILE_MB });
}));

app.post('/api/register', wrap(async (req, res) => {
  const { name, email, password, invite } = req.body || {};
  if (INVITE_CODE && invite !== INVITE_CODE) throw svc.httpErr(403, 'Wrong team invite code');
  if (!name || !email || !password) throw svc.httpErr(400, 'Name, email and password are required');
  if (String(password).length < 6) throw svc.httpErr(400, 'Password must be at least 6 characters');
  const count = (await q(`SELECT count(*)::int AS n FROM users`)).rows[0].n;
  if (count >= Number(process.env.MAX_MEMBERS || 12)) throw svc.httpErr(403, 'The team is full');
  const exists = await q(`SELECT 1 FROM users WHERE lower(email)=lower($1)`, [email]);
  if (exists.rowCount) throw svc.httpErr(409, 'This email is already registered');
  const { rows } = await q(`INSERT INTO users(name,email,password_hash,role,api_key,color) VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
    [String(name).trim().slice(0, 60), String(email).trim().toLowerCase(), await bcrypt.hash(password, 10),
      count === 0 ? 'admin' : 'member', newApiKey(), COLORS[count % COLORS.length]]);
  await q(`INSERT INTO activity(user_id,action) VALUES($1,'joined')`, [rows[0].id]);
  svc.bus.emit('event', { event: 'member', by: rows[0].name });
  setSession(res, rows[0]);
  res.json(publicUser(rows[0]));
}));

app.post('/api/login', wrap(async (req, res) => {
  const { email, password } = req.body || {};
  const { rows } = await q(`SELECT * FROM users WHERE lower(email)=lower($1)`, [String(email || '').trim()]);
  if (!rows[0] || !(await bcrypt.compare(String(password || ''), rows[0].password_hash))) {
    throw svc.httpErr(401, 'Wrong email or password');
  }
  setSession(res, rows[0]);
  res.json(publicUser(rows[0]));
}));

app.post('/api/logout', (req, res) => { res.clearCookie('token'); res.json({ ok: true }); });

app.get('/api/me', auth, (req, res) => res.json({ ...publicUser(req.user), ai: ai.enabled(), live: !SERVERLESS, maxFileMb: MAX_FILE_MB, features: publicFeatures }));

// Cheap "anything new?" check used for polling (works everywhere, required on Vercel)
app.get('/api/pulse', auth, wrap(async (req, res) => {
  const since = Number(req.query.since) || 0;
  const { rows } = await q(`SELECT
      (SELECT coalesce(max(id),0) FROM activity) AS act,
      (SELECT coalesce(max(id),0) FROM digests) AS dig,
      (SELECT count(*) FROM items WHERE ai_status='pending')::int AS pending,
      (SELECT coalesce(max(extract(epoch from updated_at)),0) FROM items)::float8 AS upd`);
  const p = rows[0];
  const recent = since ? (await q(`SELECT a.id, a.action, a.item_id, u.name AS user_name, i.title AS item_title, i.type AS item_type
    FROM activity a LEFT JOIN users u ON u.id=a.user_id LEFT JOIN items i ON i.id=a.item_id
    WHERE a.id > $1 ORDER BY a.id LIMIT 20`, [since])).rows : [];
  res.json({ ...p, recent });
}));

app.get('/api/me/mcp', auth, (req, res) => {
  const base = process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
  res.json({ url: `${base}/mcp?key=${req.user.api_key}`, key: req.user.api_key });
});

app.post('/api/me/mcp/rotate', auth, wrap(async (req, res) => {
  const key = newApiKey();
  await q(`UPDATE users SET api_key=$2 WHERE id=$1`, [req.user.id, key]);
  res.json({ ok: true });
}));

app.post('/api/me/password', auth, wrap(async (req, res) => {
  const { current, next } = req.body || {};
  if (!(await bcrypt.compare(String(current || ''), req.user.password_hash))) throw svc.httpErr(400, 'Current password is wrong');
  if (String(next || '').length < 6) throw svc.httpErr(400, 'New password must be at least 6 characters');
  await q(`UPDATE users SET password_hash=$2 WHERE id=$1`, [req.user.id, await bcrypt.hash(next, 10)]);
  res.json({ ok: true });
}));

// Admin: reset a member's password (returns a temporary one)
app.post('/api/members/:id/reset-password', auth, wrap(async (req, res) => {
  if (req.user.role !== 'admin') throw svc.httpErr(403, 'Admins only');
  const temp = crypto.randomBytes(5).toString('hex');
  const r = await q(`UPDATE users SET password_hash=$2 WHERE id=$1`, [req.params.id, await bcrypt.hash(temp, 10)]);
  if (!r.rowCount) throw svc.httpErr(404, 'Member not found');
  res.json({ tempPassword: temp });
}));

// ---------- Content ----------
app.get('/api/items', auth, wrap(async (req, res) => res.json(await svc.listItems(req.query))));
app.get('/api/items/:id', auth, wrap(async (req, res) => res.json(await svc.getItem(Number(req.params.id), req.user.id))));

const parseBody = (req) => {
  const b = { ...req.body };
  for (const k of ['tags', 'disabilities', 'features']) if (typeof b[k] === 'string' && b[k].startsWith('[')) b[k] = JSON.parse(b[k]);
  return b;
};
app.post('/api/items', auth, upload.single('file'), wrap(async (req, res) =>
  res.json(await svc.createItem(req.user, parseBody(req), req.file))));
app.put('/api/items/:id', auth, upload.single('file'), wrap(async (req, res) =>
  res.json(await svc.updateItem(req.user, Number(req.params.id), parseBody(req), req.file))));
app.delete('/api/items/:id', auth, wrap(async (req, res) => {
  await svc.deleteItem(req.user, Number(req.params.id)); res.json({ ok: true });
}));
app.post('/api/items/:id/comments', auth, wrap(async (req, res) => {
  await svc.addComment(req.user, Number(req.params.id), req.body.body); res.json({ ok: true });
}));
app.post('/api/items/:id/vote', auth, wrap(async (req, res) => res.json({ voted: await svc.toggleVote(req.user, Number(req.params.id)) })));
app.post('/api/items/:id/resummarize', auth, wrap(async (req, res) => {
  if (!ai.enabled()) throw svc.httpErr(400, 'AI is not configured yet (GEMINI_API_KEY missing)');
  ai.enqueueSummary(Number(req.params.id)); res.json({ ok: true });
}));

app.get('/api/items/:id/file', auth, wrap(async (req, res) => {
  const { rows } = await q(`SELECT f.mime, f.data, i.file_name FROM files f JOIN items i ON i.id=f.item_id WHERE f.item_id=$1`, [req.params.id]);
  if (!rows[0]) throw svc.httpErr(404, 'No file');
  res.setHeader('Content-Type', rows[0].mime);
  const name = rows[0].file_name || 'paper.pdf';
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
  res.setHeader('Content-Disposition', `${req.query.download ? 'attachment' : 'inline'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.send(rows[0].data);
}));

app.get('/api/activity', auth, wrap(async (req, res) => res.json(await svc.activityFeed(Number(req.query.limit) || 60))));
app.get('/api/members', auth, wrap(async (req, res) => res.json(await svc.members())));
app.get('/api/stats', auth, wrap(async (req, res) => res.json(await svc.stats())));
app.get('/api/digests', auth, wrap(async (req, res) => res.json(await svc.latestDigests())));
app.post('/api/digests', auth, wrap(async (req, res) => res.json(await svc.makeDigest(req.user, req.body.days || 7))));

// ---------- 3D house simulator: shared layout (devices, sensors, rules) ----------
app.get('/api/sim', auth, wrap(async (req, res) => {
  const { rows } = await q(`SELECT s.data, s.updated_at, u.name AS updated_by_name FROM sim_layouts s
    LEFT JOIN users u ON u.id=s.updated_by WHERE s.id='main'`);
  res.json(rows[0] || { data: null, updated_at: null });
}));
app.get('/api/sim/version', auth, wrap(async (req, res) => {
  const { rows } = await q(`SELECT s.updated_at, u.name AS updated_by_name FROM sim_layouts s LEFT JOIN users u ON u.id=s.updated_by WHERE s.id='main'`);
  res.json(rows[0] || { updated_at: null });
}));
app.put('/api/sim', auth, wrap(async (req, res) => {
  const { data, base } = req.body || {};
  if (!data || typeof data !== 'object' || !Array.isArray(data.items)) throw svc.httpErr(400, 'Invalid layout');
  if (JSON.stringify(data).length > 400000) throw svc.httpErr(400, 'Layout too large');
  const cur = await q(`SELECT updated_at FROM sim_layouts WHERE id='main'`);
  if (cur.rows[0] && base && new Date(cur.rows[0].updated_at).toISOString() !== new Date(base).toISOString()) {
    throw svc.httpErr(409, 'Someone else changed the house while you were editing. Reload to get their version.');
  }
  const { rows } = await q(`INSERT INTO sim_layouts(id,data,updated_by,updated_at) VALUES('main',$1,$2,now())
    ON CONFLICT (id) DO UPDATE SET data=EXCLUDED.data, updated_by=EXCLUDED.updated_by, updated_at=now() RETURNING updated_at`,
  [data, req.user.id]);
  await q(`INSERT INTO activity(user_id,action,detail) VALUES($1,'sim','updated the 3D house')`, [req.user.id]);
  svc.bus.emit('event', { event: 'sim', by: req.user.name });
  res.json({ updated_at: rows[0].updated_at });
}));

// ---------- Live updates (Server-Sent Events) ----------
app.get('/api/events', auth, (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write('retry: 5000\n\n');
  const send = (e) => res.write(`data: ${JSON.stringify(e)}\n\n`);
  svc.bus.on('event', send);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { clearInterval(ping); svc.bus.off('event', send); });
});

// ---------- MCP server for Claude ----------
mountMcp(app);

// ---------- Web app ----------
app.get('/healthz', (req, res) => res.send('ok'));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));
app.get(/^\/(?!api|mcp).*/, (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) return res.status(400).json({ error: `File too large (max ${MAX_FILE_MB} MB)` });
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

module.exports = app;

if (require.main === module) {
  migrate().then(() => {
    ready = Promise.resolve();
    app.listen(PORT, () => console.log(`Hub running on http://localhost:${PORT}  (AI summaries: ${ai.enabled() ? 'on' : 'off'})`));
  }).catch((e) => { console.error('Database setup failed:', e.message); process.exit(1); });
}
