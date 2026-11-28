// Shared logic used by the web API and the MCP server
const { EventEmitter } = require('events');
const { q } = require('./db');
const ai = require('./ai');
const { FEATURE_IDS, guessFeatures } = require('./features');

const bus = new EventEmitter();
bus.setMaxListeners(100);
const emit = (event, payload) => bus.emit('event', { event, ...payload });
ai.setUpdateHook((itemId) => emit('item', { itemId, action: 'ai' }));

const TYPES = ['paper', 'idea', 'note', 'task'];
const DISABILITIES = ['mobility', 'visual', 'hearing', 'speech', 'cognitive', 'elderly', 'all'];
const STATUSES = {
  paper: ['to-read', 'read', 'key'],
  idea: ['proposed', 'discussing', 'accepted', 'rejected'],
  note: [null],
  task: ['todo', 'doing', 'done'],
};

const ITEM_SELECT = `
  SELECT i.id, i.type, i.title, i.body, i.url, i.tags, i.disabilities, i.features, i.features_auto, i.status, i.due_date,
         i.ai_summary, i.ai_status, i.file_name, i.file_size, i.created_at, i.updated_at,
         i.author_id, au.name AS author_name, au.color AS author_color,
         i.assignee_id, asg.name AS assignee_name,
         (SELECT count(*)::int FROM votes v WHERE v.item_id=i.id) AS votes,
         (SELECT count(*)::int FROM comments c WHERE c.item_id=i.id) AS comment_count
  FROM items i
  LEFT JOIN users au ON au.id=i.author_id
  LEFT JOIN users asg ON asg.id=i.assignee_id`;

function cleanList(v, allowed) {
  if (!v) return [];
  const arr = Array.isArray(v) ? v : String(v).split(',');
  const out = [...new Set(arr.map((s) => String(s).trim().toLowerCase()).filter(Boolean))];
  return allowed ? out.filter((s) => allowed.includes(s)) : out.slice(0, 15);
}

function normalize(data, type, existing = {}) {
  const status = data.status !== undefined ? data.status : existing.status;
  const okStatus = STATUSES[type].includes(status) ? status : STATUSES[type][0];
  const url = (data.url !== undefined ? data.url : existing.url) || null;
  if (url && !/^https?:\/\//i.test(url)) throw httpErr(400, 'Link must start with http:// or https://');
  return {
    title: String(data.title ?? existing.title ?? '').trim().slice(0, 300),
    body: String(data.body ?? existing.body ?? '').slice(0, 50000),
    url,
    tags: data.tags !== undefined ? cleanList(data.tags) : existing.tags || [],
    disabilities: data.disabilities !== undefined ? cleanList(data.disabilities, DISABILITIES) : existing.disabilities || [],
    features: data.features !== undefined ? cleanList(data.features, FEATURE_IDS) : existing.features || [],
    featuresPicked: data.features !== undefined,
    status: okStatus,
    assignee_id: data.assignee_id !== undefined ? (data.assignee_id ? Number(data.assignee_id) : null) : existing.assignee_id ?? null,
    due_date: data.due_date !== undefined ? (data.due_date || null) : existing.due_date ?? null,
  };
}

function httpErr(status, message) { const e = new Error(message); e.status = status; return e; }

async function logActivity(userId, itemId, action, detail) {
  await q(`INSERT INTO activity(user_id,item_id,action,detail) VALUES($1,$2,$3,$4)`, [userId, itemId, action, detail || null]);
}

async function listItems({ type, search, disability, feature, tag, status, limit = 200 } = {}) {
  const where = [];
  const params = [];
  if (type) { params.push(type); where.push(`i.type=$${params.length}`); }
  if (status) { params.push(status); where.push(`i.status=$${params.length}`); }
  if (disability) { params.push(disability); where.push(`$${params.length}=ANY(i.disabilities)`); }
  if (feature) { params.push(feature); where.push(`$${params.length}=ANY(i.features)`); }
  if (tag) { params.push(tag.toLowerCase()); where.push(`$${params.length}=ANY(i.tags)`); }
  if (search) {
    params.push(`%${search}%`);
    const p = `$${params.length}`;
    where.push(`(i.title ILIKE ${p} OR i.body ILIKE ${p} OR i.ai_summary ILIKE ${p} OR array_to_string(i.tags,' ') ILIKE ${p})`);
  }
  params.push(Math.min(Number(limit) || 200, 500));
  const { rows } = await q(`${ITEM_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY i.updated_at DESC LIMIT $${params.length}`, params);
  return rows;
}

async function getItem(id, userId) {
  const { rows } = await q(`${ITEM_SELECT} WHERE i.id=$1`, [id]);
  if (!rows[0]) throw httpErr(404, 'Item not found');
  const item = rows[0];
  const c = await q(`SELECT c.id, c.body, c.created_at, c.author_id, u.name AS author_name, u.color AS author_color
    FROM comments c LEFT JOIN users u ON u.id=c.author_id WHERE c.item_id=$1 ORDER BY c.created_at`, [id]);
  item.comments = c.rows;
  if (userId) {
    const v = await q(`SELECT 1 FROM votes WHERE item_id=$1 AND user_id=$2`, [id, userId]);
    item.my_vote = v.rowCount > 0;
  }
  return item;
}

async function extractPdfText(buffer) {
  try {
    const { PDFParse } = require('pdf-parse');
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    const r = await parser.getText();
    await parser.destroy?.();
    return (r.text || '').replace(/\s+\n/g, '\n').slice(0, 200000);
  } catch (e) {
    console.error('PDF text extraction failed:', e.message);
    return null;
  }
}

async function attachFile(itemId, file) {
  const isPdf = file.mimetype === 'application/pdf' || /\.pdf$/i.test(file.originalname);
  const text = isPdf ? await extractPdfText(file.buffer) : null;
  await q(`INSERT INTO files(item_id,mime,data,extracted_text) VALUES($1,$2,$3,$4)
    ON CONFLICT (item_id) DO UPDATE SET mime=EXCLUDED.mime, data=EXCLUDED.data, extracted_text=EXCLUDED.extracted_text`,
  [itemId, file.mimetype || 'application/octet-stream', file.buffer, text]);
  await q(`UPDATE items SET file_name=$2, file_size=$3 WHERE id=$1`, [itemId, file.originalname.slice(0, 200), file.size]);
}

async function createItem(user, data, file) {
  const type = data.type;
  if (!TYPES.includes(type)) throw httpErr(400, 'Unknown type');
  const n = normalize(data, type);
  if (!n.title) throw httpErr(400, 'Title is required');
  // features: what the member picked, otherwise a keyword guess (the AI summary refines it later)
  const auto = n.features.length === 0;
  const features = auto ? guessFeatures(n.title, n.body, n.tags.join(' ')) : n.features;
  const { rows } = await q(`INSERT INTO items(type,title,body,url,tags,disabilities,features,features_auto,status,assignee_id,due_date,author_id)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
  [type, n.title, n.body, n.url, n.tags, n.disabilities, features, auto, n.status, n.assignee_id, n.due_date, user.id]);
  const id = rows[0].id;
  if (file) await attachFile(id, file);
  await logActivity(user.id, id, 'created', type);
  ai.enqueueSummary(id);
  emit('item', { itemId: id, action: 'created', by: user.name, title: n.title, type });
  return getItem(id, user.id);
}

async function updateItem(user, id, data, file) {
  const { rows } = await q(`SELECT * FROM items WHERE id=$1`, [id]);
  const existing = rows[0];
  if (!existing) throw httpErr(404, 'Item not found');
  const n = normalize(data, existing.type, existing);
  if (!n.title) throw httpErr(400, 'Title is required');
  let features = n.features; let auto = existing.features_auto;
  if (n.featuresPicked) auto = features.length === 0;
  if (auto && (n.featuresPicked || existing.title !== n.title || existing.body !== n.body)) features = guessFeatures(n.title, n.body, n.tags.join(' '), existing.ai_summary);
  await q(`UPDATE items SET title=$2, body=$3, url=$4, tags=$5, disabilities=$6, status=$7, assignee_id=$8, due_date=$9,
    features=$10, features_auto=$11, updated_at=now() WHERE id=$1`, [id, n.title, n.body, n.url, n.tags, n.disabilities, n.status, n.assignee_id, n.due_date, features, auto]);
  if (file) await attachFile(id, file);
  const statusChanged = existing.status !== n.status;
  const contentChanged = existing.title !== n.title || existing.body !== n.body || existing.url !== n.url || file;
  await logActivity(user.id, id, statusChanged && !contentChanged ? 'status' : 'edited', statusChanged ? n.status : null);
  if (contentChanged) ai.enqueueSummary(id);
  emit('item', { itemId: id, action: 'updated', by: user.name, title: n.title, type: existing.type });
  return getItem(id, user.id);
}

async function deleteItem(user, id) {
  const { rows } = await q(`SELECT author_id, title FROM items WHERE id=$1`, [id]);
  if (!rows[0]) throw httpErr(404, 'Item not found');
  await q(`DELETE FROM items WHERE id=$1`, [id]);
  await logActivity(user.id, null, 'deleted', rows[0].title);
  emit('item', { itemId: id, action: 'deleted', by: user.name, title: rows[0].title });
}

async function addComment(user, itemId, body) {
  body = String(body || '').trim().slice(0, 5000);
  if (!body) throw httpErr(400, 'Comment is empty');
  const it = await q(`SELECT title FROM items WHERE id=$1`, [itemId]);
  if (!it.rows[0]) throw httpErr(404, 'Item not found');
  await q(`INSERT INTO comments(item_id,author_id,body) VALUES($1,$2,$3)`, [itemId, user.id, body]);
  await q(`UPDATE items SET updated_at=now() WHERE id=$1`, [itemId]);
  await logActivity(user.id, itemId, 'commented', body.slice(0, 140));
  emit('item', { itemId, action: 'commented', by: user.name, title: it.rows[0].title });
}

async function toggleVote(user, itemId) {
  const del = await q(`DELETE FROM votes WHERE item_id=$1 AND user_id=$2`, [itemId, user.id]);
  if (del.rowCount === 0) await q(`INSERT INTO votes(item_id,user_id) VALUES($1,$2)`, [itemId, user.id]);
  emit('item', { itemId, action: 'voted', by: user.name });
  return del.rowCount === 0;
}

async function activityFeed(limit = 60) {
  const { rows } = await q(`SELECT a.id, a.action, a.detail, a.created_at, a.item_id, u.name AS user_name, u.color AS user_color,
      i.title AS item_title, i.type AS item_type
    FROM activity a LEFT JOIN users u ON u.id=a.user_id LEFT JOIN items i ON i.id=a.item_id
    ORDER BY a.created_at DESC LIMIT $1`, [Math.min(limit, 300)]);
  return rows;
}

async function changesSince(days) {
  const d = Math.max(1, Math.min(Number(days) || 7, 90));
  const items = (await q(`${ITEM_SELECT} WHERE i.updated_at > now() - ($1 || ' days')::interval ORDER BY i.updated_at DESC LIMIT 150`, [d])).rows;
  const comments = (await q(`SELECT c.body, c.created_at, u.name AS author_name, i.title AS item_title, i.id AS item_id
    FROM comments c LEFT JOIN users u ON u.id=c.author_id JOIN items i ON i.id=c.item_id
    WHERE c.created_at > now() - ($1 || ' days')::interval ORDER BY c.created_at DESC LIMIT 200`, [d])).rows;
  return { days: d, items, comments };
}

async function makeDigest(user, days) {
  const { days: d, items, comments } = await changesSince(days);
  if (!items.length && !comments.length) throw httpErr(400, `Nothing new in the last ${d} day(s)`);
  if (!ai.enabled()) throw httpErr(400, 'AI is not configured yet (GEMINI_API_KEY missing)');
  const content = await ai.digest(items, comments, d);
  const { rows } = await q(`INSERT INTO digests(days,content,created_by) VALUES($1,$2,$3) RETURNING id, created_at`, [d, content, user.id]);
  emit('digest', { by: user.name });
  return { id: rows[0].id, days: d, content, created_at: rows[0].created_at, created_by_name: user.name };
}

async function latestDigests(limit = 10) {
  const { rows } = await q(`SELECT d.*, u.name AS created_by_name FROM digests d LEFT JOIN users u ON u.id=d.created_by
    ORDER BY d.created_at DESC LIMIT $1`, [limit]);
  return rows;
}

async function members() {
  const { rows } = await q(`SELECT u.id, u.name, u.role, u.color, u.created_at,
      (SELECT count(*)::int FROM items i WHERE i.author_id=u.id) AS items,
      (SELECT count(*)::int FROM items i WHERE i.assignee_id=u.id AND i.status IN ('todo','doing')) AS open_tasks
    FROM users u ORDER BY u.created_at`);
  return rows;
}

async function stats() {
  const { rows } = await q(`SELECT type, count(*)::int AS n FROM items GROUP BY type`);
  const out = { paper: 0, idea: 0, note: 0, task: 0 };
  rows.forEach((r) => { out[r.type] = r.n; });
  const week = await q(`SELECT count(*)::int AS n FROM items WHERE created_at > now() - interval '7 days'`);
  out.this_week = week.rows[0].n;
  return out;
}

module.exports = {
  bus, TYPES, DISABILITIES, STATUSES, httpErr,
  listItems, getItem, createItem, updateItem, deleteItem, addComment, toggleVote,
  activityFeed, changesSince, makeDigest, latestDigests, members, stats,
};
