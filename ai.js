// AI summaries via Google Gemini (free tier). Works without a key: summaries just stay off.
const { q } = require('./db');
const { FEATURES, FEATURE_IDS } = require('./features');

const KEY = process.env.GEMINI_API_KEY || '';
// Model names change often; the first one that exists is used. Override with GEMINI_MODEL.
const MODELS = [process.env.GEMINI_MODEL, 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-latest']
  .filter(Boolean);
let workingModel = null;

const PROJECT_CONTEXT = `You help a team of 6 E-JUST students building their graduation project:
an AI smart home system for people with disabilities of all kinds (motor/mobility, visual, hearing,
speech, cognitive, elderly). Planned areas include fall detection (computer vision), routine/anomaly
detection from home sensors, voice/gesture/eye control of devices, caregiver alerts, a mobile app,
and later a 3D simulation of the house. Write clearly for students, in English, using short markdown
(bullets and **bold**, no tables, no H1).`;

const enabled = () => Boolean(KEY);

async function callGemini(prompt) {
  if (!KEY) throw new Error('GEMINI_API_KEY not set');
  const tryOrder = workingModel ? [workingModel, ...MODELS.filter((m) => m !== workingModel)] : MODELS;
  let lastErr;
  for (const model of tryOrder) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 4096 },
      }),
    });
    if (res.status === 404 || res.status === 400) {
      lastErr = new Error(`${model}: ${res.status} ${(await res.text()).slice(0, 200)}`);
      continue; // model name not available, try next
    }
    if (res.status === 429 && !callGemini.retried) {
      // free tier rate limit: wait and retry once
      callGemini.retried = true;
      await new Promise((r) => setTimeout(r, 30000));
      try { return await callGemini(prompt); } finally { callGemini.retried = false; }
    }
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    workingModel = model;
    const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
    if (!text) throw new Error('Empty AI response');
    return text;
  }
  throw lastErr || new Error('No Gemini model available');
}

const FEATURE_LINE = `\n\nFinally, on the very last line, write "FEATURES:" followed by the comma-separated ids of the smart home features this item is about (only from this list): ${FEATURES.map((f) => `${f.id} = ${f.label}`).join('; ')}.`;

function itemPrompt(item, extracted) {
  return baseItemPrompt(item, extracted) + FEATURE_LINE;
}
function baseItemPrompt(item, extracted) {
  const base = `Title: ${item.title}\nLink: ${item.url || '-'}\nTags: ${(item.tags || []).join(', ') || '-'}\n` +
    `Disabilities: ${(item.disabilities || []).join(', ') || '-'}\n\nMember's text:\n${item.body || '-'}\n`;
  const doc = extracted ? `\nPaper text (may be truncated):\n${extracted.slice(0, 60000)}\n` : '';
  if (item.type === 'paper') {
    return `${PROJECT_CONTEXT}\n\nA team member added this research paper/resource. Summarize it with exactly these parts:\n` +
      `**TL;DR** (2 sentences)\n**Method** (bullets: models, algorithms, hardware)\n**Data** (datasets, sensors)\n` +
      `**Results** (key numbers)\n**Use in our project** (2-4 bullets, concrete)\n**Limitations** (1-3 bullets)\n` +
      `Do not invent numbers that are not in the text; say "not stated" instead.\n\n${base}${doc}`;
  }
  if (item.type === 'idea') {
    return `${PROJECT_CONTEXT}\n\nA team member proposed this idea. Give: **Summary** (2 sentences), ` +
      `**Who it helps**, **How we could build it** (3 bullets: models/hardware/data), **Risks or questions** (2 bullets).\n\n${base}`;
  }
  if (item.type === 'note') {
    return `${PROJECT_CONTEXT}\n\nSummarize this team note/decision in 2-4 bullets, then list any **Decisions** and **Action items** found.\n\n${base}`;
  }
  return `${PROJECT_CONTEXT}\n\nSummarize this task in 1-2 sentences and suggest 2-3 concrete first steps.\n\n${base}`;
}

// Simple sequential queue so the free tier rate limit is respected
const queue = [];
let running = false;
let onUpdate = () => {};
function setUpdateHook(fn) { onUpdate = fn; }

async function summarizeOne(id) {
  try {
    const { rows } = await q(
      `SELECT i.*, f.extracted_text FROM items i LEFT JOIN files f ON f.item_id=i.id WHERE i.id=$1`, [id]);
    if (!rows[0]) return;
    let summary = await callGemini(itemPrompt(rows[0], rows[0].extracted_text));
    const m = summary.match(/\n?\**FEATURES:?\**:?\s*([^\n]*)\s*$/i);
    let features = null;
    if (m) {
      summary = summary.slice(0, m.index).trim();
      features = [...new Set(m[1].toLowerCase().split(/[^a-z]+/).filter((x) => FEATURE_IDS.includes(x)))];
    }
    if (features?.length && rows[0].features_auto) await q(`UPDATE items SET ai_summary=$2, ai_status='done', features=$3 WHERE id=$1`, [id, summary, features]);
    else await q(`UPDATE items SET ai_summary=$2, ai_status='done' WHERE id=$1`, [id, summary]);
  } catch (e) {
    console.error('AI summary failed for item', id, e.message);
    await q(`UPDATE items SET ai_status='error' WHERE id=$1`, [id]).catch(() => {});
  }
  onUpdate(id);
}

function enqueueSummary(itemId) {
  if (!enabled()) return;
  if (process.env.VERCEL) {
    // Serverless: keep the function alive after the response until the summary is saved
    const { waitUntil } = require('@vercel/functions');
    waitUntil(q(`UPDATE items SET ai_status='pending' WHERE id=$1`, [itemId]).then(() => summarizeOne(itemId)));
    return;
  }
  if (!queue.includes(itemId)) queue.push(itemId);
  q(`UPDATE items SET ai_status='pending' WHERE id=$1`, [itemId]).catch(() => {});
  run();
}

async function run() {
  if (running) return;
  running = true;
  while (queue.length) {
    const id = queue.shift();
    await summarizeOne(id);
    await new Promise((r) => setTimeout(r, 4000));
  }
  running = false;
}

async function digest(items, comments, days) {
  const lines = items.map((i) =>
    `- [${i.type}] "${i.title}" by ${i.author_name || 'unknown'}${i.status ? ` (status: ${i.status})` : ''}` +
    `${i.ai_summary ? `\n  AI summary: ${i.ai_summary.replace(/\n/g, ' ').slice(0, 600)}` : `\n  Text: ${(i.body || '').replace(/\n/g, ' ').slice(0, 400)}`}`);
  const cl = comments.map((c) => `- ${c.author_name} on "${c.item_title}": ${c.body.slice(0, 300)}`);
  const prompt = `${PROJECT_CONTEXT}\n\nWrite a team digest of everything added or changed in the last ${days} day(s). ` +
    `Sections: **Highlights** (3-5 bullets), **New research** , **Ideas & decisions**, **Tasks progress**, ` +
    `**Open questions / next steps**. Mention who did what. Skip empty sections.\n\nItems:\n${lines.join('\n') || 'none'}\n\nComments:\n${cl.join('\n') || 'none'}`;
  return callGemini(prompt);
}

module.exports = { enabled, enqueueSummary, setUpdateHook, digest, callGemini };
