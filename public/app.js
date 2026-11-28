/* AI Home Sys — Team Hub (vanilla JS, no build step) */
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const an = (w) => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TYPES = {
  paper: { one: 'Paper', many: 'Papers', route: 'papers', statuses: ['to-read', 'read', 'key'] },
  idea: { one: 'Idea', many: 'Ideas', route: 'ideas', statuses: ['proposed', 'discussing', 'accepted', 'rejected'] },
  note: { one: 'Note', many: 'Notes & decisions', route: 'notes', statuses: [] },
  task: { one: 'Task', many: 'Tasks', route: 'tasks', statuses: ['todo', 'doing', 'done'] },
};
const STATUS_LABEL = { 'to-read': 'To read', read: 'Read', key: 'Key paper', proposed: 'Proposed', discussing: 'Discussing', accepted: 'Accepted', rejected: 'Rejected', todo: 'To do', doing: 'In progress', done: 'Done' };
const DIS = { mobility: 'Mobility', visual: 'Visual', hearing: 'Hearing', speech: 'Speech', cognitive: 'Cognitive', elderly: 'Elderly', all: 'All' };

const ICON = {
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  papers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/></svg>',
  ideas: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/></svg>',
  notes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 4h16v12l-4 4H4z"/><path d="M8 9h8M8 13h5"/></svg>',
  tasks: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 6l2 2 3-3M4 13l2 2 3-3M12 7h8M12 14h8M12 20h8"/></svg>',
  digest: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3l2.2 5.3L20 9l-4.4 3.8L17 19l-5-3-5 3 1.4-6.2L4 9l5.8-.7z"/></svg>',
  team: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.6c2.6-.3 4.8 1.4 5.5 4.4"/></svg>',
  house: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 10.5 12 4l9 6.5"/><path d="M5 9.5V20h14V9.5"/><path d="M9.5 20v-5h5v5"/><circle cx="16.5" cy="12.5" r="1.2"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>',
};

const state = { me: null, setup: null, members: [], stats: {}, live: false, filters: {}, openId: null };

// ---------- helpers ----------
async function api(path, opts = {}) {
  const init = { credentials: 'same-origin', ...opts };
  if (opts.json !== undefined) {
    init.method = init.method || 'POST';
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(opts.json);
  }
  const res = await fetch(path, init);
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (res.status === 401 && !path.startsWith('/api/login')) { state.me = null; render(); }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}

function ago(d) {
  const s = (Date.now() - new Date(d)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
const initials = (n) => esc((n || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase());
const avatar = (name, color, big) => `<span class="avatar${big ? ' big' : ''}" style="background:${esc(color || '#6b7f7c')}" aria-hidden="true">${initials(name)}</span>`;

function md(src) {
  if (!src) return '';
  const inline = (t) => esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
  const out = [];
  let list = null;
  for (const raw of String(src).split('\n')) {
    const line = raw.trimEnd();
    const li = line.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)$/);
    if (li) { if (!list) { list = []; } list.push(`<li>${inline(li[1])}</li>`); continue; }
    if (list) { out.push(`<ul>${list.join('')}</ul>`); list = null; }
    const h = line.match(/^#{1,4}\s+(.*)$/);
    if (h) out.push(`<h4>${inline(h[1])}</h4>`);
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  if (list) out.push(`<ul>${list.join('')}</ul>`);
  return out.join('');
}
const FEAT = () => Object.fromEntries((state.me?.features || []).map((f) => [f.id, f.label]));
const plain = (t, n = 220) => String(t || '').replace(/[*#`>_\-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 5000);
}

const route = () => (location.hash.replace(/^#\/?/, '').split('?')[0] || 'today');

// ---------- auth ----------
async function boot() {
  try { state.setup = await api('/api/setup'); } catch { state.setup = {}; }
  try { state.me = await api('/api/me'); } catch { state.me = null; }
  if (state.me) await loadShared();
  render();
  if (state.me) connectLive();
}

async function loadShared() {
  [state.members, state.stats] = await Promise.all([api('/api/members'), api('/api/stats')]);
}

function authView(mode) {
  const first = state.setup && !state.setup.hasUsers;
  mode = mode || (first ? 'register' : 'login');
  const reg = mode === 'register';
  $('#app').innerHTML = `
  <div class="auth">
    <div class="art paving"><h1>AI Home Sys team hub</h1><p>Papers, ideas, decisions and tasks for the smart home for disabled people, shared by the whole team as soon as they're added.</p></div>
    <div class="panel"><div>
      <h2>${reg ? (first ? 'Create the first account' : 'Join the team') : 'Log in'}</h2>
      <p class="switch" style="margin:0 0 18px">${first && reg ? 'You will be the hub admin.' : ''}</p>
      <form class="form" id="authForm" novalidate>
        ${reg ? '<label>Your name<input type="text" name="name" autocomplete="name" required></label>' : ''}
        <label>Email<input type="email" name="email" autocomplete="email" required></label>
        <label>Password<input type="password" name="password" autocomplete="${reg ? 'new-password' : 'current-password'}" minlength="6" required></label>
        ${reg && state.setup?.inviteRequired ? '<label>Team invite code<span class="hint">Ask the hub admin for it.</span><input type="text" name="invite" required></label>' : ''}
        <p class="err" id="authErr" role="alert"></p>
        <button class="btn" type="submit">${reg ? 'Create account' : 'Log in'}</button>
      </form>
      <p class="switch">${reg ? 'Already have an account? <button type="button" data-mode="login">Log in</button>' : 'New to the team? <button type="button" data-mode="register">Create an account</button>'}</p>
    </div></div>
  </div>`;
  $('[data-mode]').onclick = (e) => authView(e.target.dataset.mode);
  $('#authForm').onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    try {
      state.me = await api(reg ? '/api/register' : '/api/login', { json: body });
      state.me = await api('/api/me');
      await loadShared();
      location.hash = '#/today';
      render();
      connectLive();
    } catch (err) { $('#authErr').textContent = err.message; }
  };
  $('input', $('#authForm')).focus();
}

// ---------- shell ----------
const NAV = [
  ['today', 'Today', 'today'], ['papers', 'Papers', 'papers'], ['ideas', 'Ideas', 'ideas'],
  ['notes', 'Notes & decisions', 'notes'], ['tasks', 'Tasks', 'tasks'], ['digest', 'AI digest', 'digest'], ['sim.html', '3D house', 'house'], ['team', 'Team & Claude', 'team'],
];
const COUNT_KEY = { papers: 'paper', ideas: 'idea', notes: 'note', tasks: 'task' };

function render() {
  if (!state.me) return authView();
  const r = route();
  $('#app').innerHTML = `
  <div class="shell">
    <nav class="rail" aria-label="Main">
      <div class="strip paving" aria-hidden="true"></div>
      <div class="brand"><b>AI Home Sys</b><span>Graduation project hub</span></div>
      <div class="nav">${NAV.map(([k, label, ic]) => `<a href="${k.endsWith('.html') ? `/${k}` : `#/${k}`}" ${r === k ? 'aria-current="page"' : ''}>${ICON[ic]}${label}${COUNT_KEY[k] ? `<span class="count">${state.stats[COUNT_KEY[k]] ?? ''}</span>` : ''}</a>`).join('')}</div>
      <div class="me">${avatar(state.me.name, state.me.color)} ${esc(state.me.name)}<br>
        <span id="liveLabel"><span class="live-dot ${state.live ? '' : 'off'}"></span>${state.live ? 'Live' : 'Connecting'}</span> · <button id="logout">Log out</button></div>
    </nav>
    <main id="main" tabindex="-1"><div class="col" id="view"></div></main>
    <aside class="side" aria-label="Live activity"><h2><span class="live-dot ${state.live ? '' : 'off'}"></span>Live activity</h2><ul class="feed" id="sideFeed"></ul></aside>
  </div>
  <nav class="tabbar" aria-label="Main">
    ${[['today', 'Today'], ['papers', 'Papers'], ['ideas', 'Ideas'], ['tasks', 'Tasks'], ['more', 'More']].map(([k, l]) =>
    `<a href="#/${k}" ${r === k || (k === 'more' && ['notes', 'digest', 'team', 'more'].includes(r)) ? 'aria-current="page"' : ''}>${ICON[k === 'more' ? 'more' : k]}${l}</a>`).join('')}
  </nav>
  <button class="fab paving" id="fab" aria-label="Add to the hub">+</button>`;
  $('#logout').onclick = logout;
  $('#fab').onclick = () => openForm(COUNT_KEY[r] || 'paper');
  renderView();
  renderSideFeed();
}

async function logout() {
  await api('/api/logout', { method: 'POST' }).catch(() => {});
  state.me = null; es?.close(); clearInterval(pollTimer); render();
}

const VIEWS = { today: viewToday, papers: () => viewList('paper'), ideas: () => viewList('idea'), notes: () => viewList('note'), tasks: viewTasks, digest: viewDigest, team: viewTeam, more: viewMore };
async function renderView() {
  const fn = VIEWS[route()] || viewToday;
  try { await fn(); } catch (e) { $('#view').innerHTML = `<div class="empty"><p>${esc(e.message)}</p><button class="btn" onclick="renderView()">Try again</button></div>`; }
}

function head(title, sub, type) {
  return `<div class="page-head"><div class="grow"><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>
    ${type ? `<button class="btn add-btn paving" data-add="${type}">Add ${TYPES[type].one.toLowerCase()}</button>` : ''}</div>`;
}
function bindAdd() { $$('[data-add]').forEach((b) => { b.onclick = () => openForm(b.dataset.add); }); }

// ---------- item rows ----------
function rowHtml(i) {
  const st = i.status ? `<span class="status ${esc(i.status)}">${esc(STATUS_LABEL[i.status] || i.status)}</span>` : '';
  const summary = i.ai_summary ? plain(i.ai_summary) : plain(i.body);
  return `<li class="row" data-type="${i.type}">
    <span class="bar" aria-hidden="true"></span>
    <button class="open" data-open="${i.id}">
      <h3>${esc(i.title)}</h3>
      ${summary ? `<p class="sum">${esc(summary)}</p>` : ''}
      <span class="meta">
        <span>${TYPES[i.type].one}</span>${st}
        <span class="who">${avatar(i.author_name, i.author_color)}${esc(i.author_name || 'Team folder')}</span>
        ${i.assignee_name ? `<span>→ ${esc(i.assignee_name)}</span>` : ''}
        ${(i.features || []).slice(0, 3).map((f) => `<span class="tag feat">${esc(FEAT()[f] || f)}</span>`).join('')}
        ${(i.disabilities || []).map((d) => `<span class="tag dis">${esc(DIS[d] || d)}</span>`).join('')}
        ${(i.tags || []).slice(0, 3).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
        ${i.ai_status === 'pending' ? '<span class="ai-flag">AI summarizing…</span>' : ''}
      </span>
    </button>
    <span class="side-info">${ago(i.updated_at)}<br>${i.votes ? `${i.votes} vote${i.votes > 1 ? 's' : ''}` : ''}${i.votes && i.comment_count ? ', ' : ''}${i.comment_count ? `${i.comment_count} comment${i.comment_count > 1 ? 's' : ''}` : ''}${i.file_name ? `<br><a href="/api/items/${i.id}/file?download=1" download>Download PDF</a>` : ''}</span>
  </li>`;
}
function bindOpen(root = document) { $$('[data-open]', root).forEach((b) => { b.onclick = () => openItem(Number(b.dataset.open)); }); }

// ---------- views ----------
async function viewToday() {
  const [items, digests, activity] = await Promise.all([api('/api/items?limit=8'), api('/api/digests'), api('/api/activity?limit=15')]);
  const s = state.stats;
  const d = digests[0];
  $('#view').innerHTML = `
    ${head(`Hi ${esc(state.me.name.split(' ')[0])}`, 'Everything the team found, proposed and decided, newest first.')}
    <div class="today">
      <p class="counts"><span><b>${s.this_week ?? 0}</b>added this week</span><span><b>${s.paper ?? 0}</b>papers</span><span><b>${s.idea ?? 0}</b>ideas</span><span><b>${s.task ?? 0}</b>tasks</span></p>
      <section class="digest-box" aria-labelledby="dg">
        <h2 id="dg">Latest AI digest</h2>
        ${d ? `<p class="meta" style="margin-bottom:10px">Last ${d.days} day${d.days > 1 ? 's' : ''} · written ${ago(d.created_at)}${d.created_by_name ? ` for ${esc(d.created_by_name)}` : ''}</p><div class="prose">${md(d.content.split('\n').slice(0, 14).join('\n'))}</div><a href="#/digest">Read all digests</a>`
    : `<p>No digest yet. A digest summarizes what everyone added, so nobody has to scroll through it all.</p><a class="btn small" href="#/digest">Write the first digest</a>`}
      </section>
      <section aria-labelledby="ra">
        <h2 class="section-title" id="ra">Recently updated</h2>
        ${items.length ? `<ul class="list">${items.map(rowHtml).join('')}</ul>` : `<div class="empty"><p>The hub is empty. Start by adding a paper you've read or an idea you have.</p><button class="btn add-btn paving" data-add="paper">Add a paper</button></div>`}
      </section>
      <section class="home-activity" style="display:none" aria-labelledby="la">
        <h2 class="section-title" id="la">Activity</h2><ul class="feed">${activity.map(feedLi).join('')}</ul>
      </section>
    </div>`;
  bindOpen($('#view')); bindAdd(); bindFeed($('#view'));
}

async function viewList(type) {
  const f = state.filters[type] || (state.filters[type] = {});
  const params = new URLSearchParams({ type });
  if (f.search) params.set('search', f.search);
  if (f.disability) params.set('disability', f.disability);
  if (f.feature) params.set('feature', f.feature);
  if (f.status) params.set('status', f.status);
  const items = await api(`/api/items?${params}`);
  const sub = {
    paper: 'Research papers, articles and datasets. Attach the PDF and the AI writes a structured summary.',
    idea: 'Feature ideas for the smart home. Vote for the ones worth building.',
    note: 'Meeting notes, decisions and changes to the plan.',
  }[type];
  const firstLoad = !$('#view .filters') || $('#view').dataset.type !== type;
  if (firstLoad) {
    $('#view').dataset.type = type;
    $('#view').innerHTML = `${head(TYPES[type].many, sub, type)}
      <div class="filters" role="search">
        <label class="sr" for="q">Search ${TYPES[type].many.toLowerCase()}</label>
        <input class="search" id="q" type="search" placeholder="Search titles, text, summaries" value="${esc(f.search || '')}">
        <select class="chip" id="ff" aria-label="Smart home feature"><option value="">All smart home features</option>${(state.me.features || []).map((x) => `<option value="${x.id}" ${f.feature === x.id ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select>
        <select class="chip" id="fd" aria-label="Disability"><option value="">All disabilities</option>${Object.entries(DIS).map(([k, v]) => `<option value="${k}" ${f.disability === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
        ${TYPES[type].statuses.length ? `<select class="chip" id="fs" aria-label="Status"><option value="">Any status</option>${TYPES[type].statuses.map((st) => `<option value="${st}" ${f.status === st ? 'selected' : ''}>${STATUS_LABEL[st]}</option>`).join('')}</select>` : ''}
      </div><div id="listWrap"></div>`;
    let t;
    $('#q').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { f.search = e.target.value.trim(); viewList(type); }, 250); };
    $('#fd').onchange = (e) => { f.disability = e.target.value; viewList(type); };
    $('#ff').onchange = (e) => { f.feature = e.target.value; viewList(type); };
    if ($('#fs')) $('#fs').onchange = (e) => { f.status = e.target.value; viewList(type); };
    bindAdd();
  }
  const filtered = f.search || f.disability || f.feature || f.status;
  $('#listWrap').innerHTML = items.length ? `<ul class="list">${items.map(rowHtml).join('')}</ul>`
    : `<div class="empty"><p>${filtered ? 'Nothing matches these filters.' : `No ${TYPES[type].many.toLowerCase()} yet.`}</p>${filtered ? '' : `<button class="btn add-btn paving" data-add="${type}">Add the first one</button>`}</div>`;
  bindOpen($('#listWrap')); bindAdd();
}

async function viewTasks() {
  const items = await api('/api/items?type=task');
  const lanes = TYPES.task.statuses;
  $('#view').dataset.type = 'task';
  $('#view').innerHTML = `${head('Tasks', 'Who is researching what. Drag a card or use its buttons to move it.', 'task')}
    <div class="board">${lanes.map((st) => {
    const list = items.filter((i) => i.status === st);
    return `<section class="lane" data-lane="${st}" aria-label="${STATUS_LABEL[st]}"><h2>${STATUS_LABEL[st]}<span>${list.length}</span></h2>
        ${list.map((i) => `<article class="card" draggable="true" data-id="${i.id}">
          <h3><button class="open" style="all:unset;cursor:pointer" data-open="${i.id}">${esc(i.title)}</button></h3>
          <div class="meta">${i.assignee_name ? `<span class="who">${avatar(i.assignee_name, (state.members.find((m) => m.id === i.assignee_id) || {}).color)}${esc(i.assignee_name)}</span>` : '<span>Unassigned</span>'}${i.due_date ? `<span>Due ${new Date(i.due_date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>` : ''}</div>
          <div class="moves">${lanes.filter((l) => l !== st).map((l) => `<button class="btn ghost small" data-move="${i.id}" data-to="${l}">${STATUS_LABEL[l]}</button>`).join('')}</div>
        </article>`).join('') || '<p class="meta" style="margin:4px">Nothing here.</p>'}
      </section>`;
  }).join('')}</div>`;
  bindOpen($('#view')); bindAdd();
  const move = async (id, to) => { try { await api(`/api/items/${id}`, { method: 'PUT', json: { status: to } }); viewTasks(); } catch (e) { toast(e.message); } };
  $$('[data-move]').forEach((b) => { b.onclick = () => move(b.dataset.move, b.dataset.to); });
  $$('.card').forEach((c) => { c.ondragstart = (e) => e.dataTransfer.setData('text/plain', c.dataset.id); });
  $$('.lane').forEach((l) => {
    l.ondragover = (e) => { e.preventDefault(); l.classList.add('drop'); };
    l.ondragleave = () => l.classList.remove('drop');
    l.ondrop = (e) => { e.preventDefault(); l.classList.remove('drop'); move(e.dataTransfer.getData('text/plain'), l.dataset.lane); };
  });
}

async function viewDigest() {
  const digests = await api('/api/digests');
  const aiOn = state.me.ai;
  $('#view').innerHTML = `${head('AI digest', 'A summary of everything the team added or changed, so nobody misses anything.')}
    <div class="panel-box">
      <h2>Write a new digest</h2>
      ${aiOn ? `<form class="filters" id="dgForm" style="margin:0"><label for="days" class="sr">Period</label>
        <select class="chip" id="days" name="days"><option value="1">Last day</option><option value="3">Last 3 days</option><option value="7" selected>Last week</option><option value="14">Last 2 weeks</option><option value="30">Last month</option></select>
        <button class="btn" type="submit">Write digest</button></form><p class="err" id="dgErr" role="alert"></p>`
    : `<p>Automatic AI is off on this server (no Gemini key yet). You can still get digests through Claude: connect the hub on the <a href="#/team">Team & Claude</a> page, then ask Claude to "write a team digest of the last week and publish it".</p>`}
    </div>
    ${digests.length ? digests.map((d) => `<article class="panel-box"><p class="meta" style="margin:0 0 10px">Last ${d.days} day${d.days > 1 ? 's' : ''} · ${new Date(d.created_at).toLocaleString()} ${d.created_by_name ? `· for ${esc(d.created_by_name)}` : ''}</p><div class="prose">${md(d.content)}</div></article>`).join('')
    : '<div class="empty"><p>No digests yet.</p></div>'}`;
  if ($('#dgForm')) {
    $('#dgForm').onsubmit = async (e) => {
      e.preventDefault();
      const btn = $('button', e.target); btn.disabled = true; btn.textContent = 'Writing…';
      try { await api('/api/digests', { json: { days: Number($('#days').value) } }); viewDigest(); } catch (err) { $('#dgErr').textContent = err.message; btn.disabled = false; btn.textContent = 'Write digest'; }
    };
  }
}

async function viewTeam() {
  const [members, mcp] = await Promise.all([api('/api/members'), api('/api/me/mcp')]);
  state.members = members;
  const admin = state.me.role === 'admin';
  $('#view').innerHTML = `${head('Team & Claude', `${members.length} member${members.length === 1 ? '' : 's'} in the hub.`)}
    <div class="members">${members.map((m) => `<div class="member">${avatar(m.name, m.color, true)}<div><b>${esc(m.name)}${m.role === 'admin' ? ' (admin)' : ''}</b>
      <small>${m.items} added · ${m.open_tasks} open task${m.open_tasks === 1 ? '' : 's'}</small>
      ${admin && m.id !== state.me.id ? `<br><button class="btn ghost small" data-reset="${m.id}" style="margin-top:6px">Reset password</button>` : ''}</div></div>`).join('')}</div>

    <section class="panel-box" aria-labelledby="cc">
      <h2 id="cc">Connect your Claude to the hub</h2>
      <p>This is your personal connector link. With it, Claude can read everything in the hub, summarize new papers and post ideas, notes and comments as you. Keep it private, like a password.</p>
      <div class="codebox"><label class="sr" for="mcpUrl">Your connector URL</label><input id="mcpUrl" type="password" readonly value="${esc(mcp.url)}">
        <button class="btn ghost small" id="showKey" type="button">Show</button><button class="btn small" id="copyKey" type="button">Copy</button></div>
      <ol class="steps" style="margin-top:14px">
        <li>In Claude (web or desktop), open the connectors settings and add a <b>custom connector</b>.</li>
        <li>Name it <b>AI Home Sys Hub</b> and paste your URL above.</li>
        <li>In any chat, try: "What did the team add to the hub this week?", "Summarize the papers that have no summary and save them", or "Add an idea: voice control in Egyptian Arabic".</li>
      </ol>
      <button class="btn ghost small" id="rotate" type="button">Make a new link (old one stops working)</button>
    </section>

    <section class="panel-box" aria-labelledby="pw">
      <h2 id="pw">Change your password</h2>
      <form class="form" id="pwForm" style="max-width:420px"><label>Current password<input type="password" name="current" autocomplete="current-password" required></label>
        <label>New password<input type="password" name="next" autocomplete="new-password" minlength="6" required></label>
        <p class="err" id="pwErr" role="alert"></p><button class="btn" type="submit">Change password</button></form>
    </section>`;
  $('#showKey').onclick = (e) => { const i = $('#mcpUrl'); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; e.target.textContent = show ? 'Hide' : 'Show'; };
  $('#copyKey').onclick = async () => { await navigator.clipboard.writeText(mcp.url); toast('Connector link copied'); };
  $('#rotate').onclick = async () => { if (!confirm('Make a new link? Claude stops working with the old one until you update it.')) return; await api('/api/me/mcp/rotate', { method: 'POST' }); toast('New link created'); viewTeam(); };
  $('#pwForm').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/api/me/password', { json: Object.fromEntries(new FormData(e.target)) }); e.target.reset(); $('#pwErr').textContent = ''; toast('Password changed'); } catch (err) { $('#pwErr').textContent = err.message; }
  };
  $$('[data-reset]').forEach((b) => {
    b.onclick = async () => {
      const m = members.find((x) => x.id === Number(b.dataset.reset));
      if (!confirm(`Reset ${m.name}'s password?`)) return;
      const r = await api(`/api/members/${m.id}/reset-password`, { method: 'POST' });
      alert(`Temporary password for ${m.name}: ${r.tempPassword}\nSend it to them privately; they can change it on this page.`);
    };
  });
}

function viewMore() {
  $('#view').innerHTML = `${head('More')}<ul class="list">
    ${[['notes', 'Notes & decisions', 'Meeting notes and plan changes'], ['digest', 'AI digest', 'Summaries of what the team added'], ['sim.html', '3D house simulator', 'Try devices, sensors and emergencies in a virtual apartment'], ['team', 'Team & Claude', 'Members, your Claude connector, password']]
    .map(([k, t, s]) => `<li class="row" data-type="note"><span class="bar" aria-hidden="true"></span><a class="open" href="${k.endsWith('.html') ? `/${k}` : `#/${k}`}" style="padding:16px 18px;text-decoration:none;color:inherit;display:block"><h3>${t}</h3><p class="sum">${s}</p></a></li>`).join('')}
  </ul><p style="margin-top:20px">Signed in as ${esc(state.me.name)}. <button class="btn ghost small" id="logout2">Log out</button></p>`;
  $('#logout2').onclick = logout;
}

// ---------- activity feed ----------
const ACTION = { sim: 'updated the 3D house', created: 'added', edited: 'edited', status: 'moved', commented: 'commented on', deleted: 'deleted', joined: 'joined the team' };
function feedLi(a, fresh) {
  const what = a.item_id ? `<button data-open="${a.item_id}">${esc(a.item_title || 'an item')}</button>` : (a.action === 'deleted' ? `“${esc(a.detail)}”` : '');
  const extra = a.action === 'status' && a.detail ? ` to ${esc(STATUS_LABEL[a.detail] || a.detail)}` : '';
  const type = a.item_type && a.action === 'created' ? ` ${an(TYPES[a.item_type].one.toLowerCase())}:` : '';
  return `<li class="${fresh ? 'fresh' : ''}">${avatar(a.user_name, a.user_color)}<div><b>${esc(a.user_name || 'Someone')}</b> ${ACTION[a.action] || a.action}${type} ${what}${extra}<time datetime="${a.created_at}">${ago(a.created_at)}</time></div></li>`;
}
function bindFeed(root) { bindOpen(root); }
let lastFeedTop = null;
async function renderSideFeed() {
  const el = $('#sideFeed');
  if (!el || getComputedStyle(el.closest('.side')).display === 'none') return;
  const acts = await api('/api/activity?limit=40').catch(() => []);
  el.innerHTML = acts.map((a) => feedLi(a, lastFeedTop !== null && a.id > lastFeedTop)).join('') || '<li><span></span><div>No activity yet.</div></li>';
  lastFeedTop = acts[0]?.id ?? 0;
  bindFeed(el);
}

// ---------- item dialog ----------
let dlg;
function dialog() {
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.addEventListener('close', () => { state.openId = null; });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    document.body.append(dlg);
  }
  return dlg;
}

async function openItem(id) {
  const d = dialog();
  state.openId = id;
  let i;
  try { i = await api(`/api/items/${id}`); } catch (e) { toast(e.message); return; }
  const canDelete = true; // every team member can delete
  const statuses = TYPES[i.type].statuses;
  const aiBlock = i.ai_summary
    ? `<div class="ai-panel"><h3>AI summary</h3><div class="prose">${md(i.ai_summary)}</div></div>`
    : i.ai_status === 'pending' ? '<div class="ai-panel"><h3>AI summary</h3><p>Summarizing… this updates by itself.</p></div>'
      : i.ai_status === 'error' ? '<div class="ai-panel"><h3>AI summary</h3><p>The AI couldn\'t summarize this one. Try again, or ask Claude through the hub connector.</p></div>'
        : `<div class="ai-panel"><h3>AI summary</h3><p>No summary yet.${state.me.ai ? '' : ' Ask Claude (via the hub connector) to "summarize items that need a summary".'}</p></div>`;
  d.innerHTML = `
    <div class="dlg-head"><div style="flex:1"><p class="meta" style="margin:0 0 4px">${TYPES[i.type].one} · ${i.author_name ? `added by ${esc(i.author_name)}` : 'imported from the papers folder'} ${ago(i.created_at)}</p><h2 id="dlgTitle">${esc(i.title)}</h2></div>
      <button class="x" aria-label="Close" id="dlgClose">×</button></div>
    <div class="dlg-body">
      <div class="meta">
        ${i.assignee_name ? `<span>Assigned to ${esc(i.assignee_name)}</span>` : ''}${i.due_date ? `<span>Due ${new Date(i.due_date).toLocaleDateString()}</span>` : ''}
        ${(i.features || []).map((x) => `<span class="tag feat">${esc(FEAT()[x] || x)}</span>`).join('')}
        ${(i.disabilities || []).map((x) => `<span class="tag dis">${esc(DIS[x] || x)}</span>`).join('')}
        ${(i.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
      </div>
      <div class="actions">
        ${statuses.length ? `<label class="sr" for="stSel">Status</label><select class="chip" id="stSel">${statuses.map((s) => `<option value="${s}" ${s === i.status ? 'selected' : ''}>${STATUS_LABEL[s]}</option>`).join('')}</select>` : ''}
        <button class="btn ghost small" id="voteBtn" aria-pressed="${i.my_vote}">${i.my_vote ? 'Voted' : 'Vote'} (${i.votes})</button>
        ${i.url ? `<a class="btn ghost small" href="${esc(i.url)}" target="_blank" rel="noopener">Open link</a>` : ''}
        ${i.file_name ? `<a class="btn small" href="/api/items/${i.id}/file?download=1" download="${esc(i.file_name)}">Download PDF</a><a class="btn ghost small" href="/api/items/${i.id}/file" target="_blank" rel="noopener">Open PDF</a>` : ''}
        <button class="btn ghost small" id="editBtn">Edit</button>
        ${state.me.ai ? '<button class="btn ghost small" id="aiBtn">Summarize again</button>' : ''}
        ${canDelete ? '<button class="btn danger small" id="delBtn">Delete</button>' : ''}
      </div>
      ${i.body ? `<div class="prose">${md(i.body)}</div>` : ''}
      ${aiBlock}
      <h3 style="margin:22px 0 4px;font-size:1.05rem">Comments (${i.comments.length})</h3>
      <ul class="comments">${i.comments.map((c) => `<li>${avatar(c.author_name, c.author_color)}<div><b>${esc(c.author_name || 'Someone')}</b><time>${ago(c.created_at)}</time><div class="prose">${md(c.body)}</div></div></li>`).join('')}</ul>
      <form class="form" id="cForm"><label class="sr" for="cBody">Add a comment</label><textarea id="cBody" placeholder="Add a comment" style="min-height:80px" required></textarea><div><button class="btn small" type="submit">Post comment</button></div></form>
    </div>`;
  d.setAttribute('aria-labelledby', 'dlgTitle');
  if (!d.open) d.showModal();
  $('#dlgClose', d).onclick = () => d.close();
  $('#voteBtn', d).onclick = async () => { await api(`/api/items/${id}/vote`, { method: 'POST' }); openItem(id); };
  $('#editBtn', d).onclick = () => { d.close(); openForm(i.type, i); };
  if ($('#stSel', d)) $('#stSel', d).onchange = async (e) => { await api(`/api/items/${id}`, { method: 'PUT', json: { status: e.target.value } }); toast('Status updated'); };
  if ($('#aiBtn', d)) $('#aiBtn', d).onclick = async () => { await api(`/api/items/${id}/resummarize`, { method: 'POST' }); toast('Summarizing… this updates by itself'); openItem(id); };
  if ($('#delBtn', d)) {
    $('#delBtn', d).onclick = async () => {
      if (!confirm(`Delete “${i.title}” for the whole team? This can't be undone.`)) return;
      await api(`/api/items/${id}`, { method: 'DELETE' }); d.close(); toast('Deleted');
    };
  }
  $('#cForm', d).onsubmit = async (e) => {
    e.preventDefault();
    const body = $('#cBody', d).value.trim();
    if (!body) return;
    try { await api(`/api/items/${id}/comments`, { json: { body } }); openItem(id); } catch (err) { toast(err.message); }
  };
}

// ---------- add / edit form ----------
function openForm(type, item) {
  const d = dialog();
  const editing = Boolean(item);
  const it = item || {};
  const draw = (t) => {
    const statuses = TYPES[t].statuses;
    const bodyLabel = { paper: 'Why it matters for our project', idea: 'Describe the idea', note: 'Note', task: 'Details' }[t];
    $('#fields', d).innerHTML = `
      <label>Title<input type="text" name="title" required maxlength="300" value="${esc(it.title || '')}" placeholder="${{ paper: 'e.g. Vision-based fall detection with CNNs', idea: 'e.g. Eye-blink control for users who cannot move', note: 'e.g. Meeting 21 Nov: chose the fall detection dataset', task: 'e.g. Compare 3 fall detection datasets' }[t]}"></label>
      ${t === 'paper' ? `<label>Link<span class="hint">DOI, arXiv, Google Scholar, GitHub…</span><input type="url" name="url" value="${esc(it.url || '')}" placeholder="https://"></label>
        <label>PDF file<span class="hint">${it.file_name ? `Current: ${esc(it.file_name)}. Choose a file to replace it.` : `Optional, up to ${state.me.maxFileMb || 20} MB. The AI reads it to write the summary.`}</span><input type="file" name="file" accept="application/pdf,.pdf"></label>` : ''}
      <label>${bodyLabel}<textarea name="body">${esc(it.body || '')}</textarea></label>
      ${t === 'task' ? `<div class="two"><label>Assigned to<select name="assignee_id"><option value="">Nobody yet</option>${state.members.map((m) => `<option value="${m.id}" ${it.assignee_id === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
        <label>Due date<input type="date" name="due_date" value="${it.due_date ? String(it.due_date).slice(0, 10) : ''}"></label></div>` : ''}
      ${statuses.length ? `<label>Status<select name="status">${statuses.map((s) => `<option value="${s}" ${s === it.status ? 'selected' : ''}>${STATUS_LABEL[s]}</option>`).join('')}</select></label>` : ''}
      <fieldset><legend>Which disabilities does it relate to?</legend><div class="filters" style="margin:0">
        ${Object.entries(DIS).map(([k, v]) => `<button type="button" class="chip" data-dis="${k}" aria-pressed="${(it.disabilities || []).includes(k)}">${v}</button>`).join('')}</div></fieldset>
      <fieldset><legend>Which smart home features is it about?<span class="hint" style="display:block;font-weight:400">${editing ? 'Ticked ones were picked by the AI or a teammate. Adjust them if needed.' : 'Leave empty and the AI picks them for you.'}</span></legend><div class="filters" style="margin:0">
        ${(state.me.features || []).map((x) => `<button type="button" class="chip" data-feat="${x.id}" aria-pressed="${(it.features || []).includes(x.id)}">${esc(x.label)}</button>`).join('')}</div></fieldset>
      <label>Tags<span class="hint">Comma separated, e.g. fall detection, CNN, dataset</span><input type="text" name="tags" value="${esc((it.tags || []).join(', '))}"></label>`;
    $$('[data-dis], [data-feat]', d).forEach((b) => { b.onclick = () => { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); if (b.dataset.feat) d.dataset.featTouched = '1'; }; });
    delete d.dataset.featTouched;
  };
  d.innerHTML = `
    <div class="dlg-head"><h2 id="dlgTitle">${editing ? `Edit ${TYPES[type].one.toLowerCase()}` : 'Add to the hub'}</h2><button class="x" aria-label="Close" id="dlgClose">×</button></div>
    <div class="dlg-body"><form class="form" id="itemForm" novalidate>
      ${editing ? '' : `<fieldset><legend>What are you adding?</legend><div class="type-pick">${Object.entries(TYPES).map(([k, v]) => `<label><input type="radio" name="type" value="${k}" ${k === type ? 'checked' : ''}><span>${v.one}</span></label>`).join('')}</div></fieldset>`}
      <div id="fields" class="form"></div>
      <p class="err" id="formErr" role="alert"></p>
      <div><button class="btn" type="submit">${editing ? 'Save changes' : 'Add to the hub'}</button></div>
    </form></div>`;
  d.setAttribute('aria-labelledby', 'dlgTitle');
  draw(type);
  $$('input[name=type]', d).forEach((r) => { r.onchange = () => { type = r.value; draw(type); }; });
  if (!d.open) d.showModal();
  $('#dlgClose', d).onclick = () => d.close();
  setTimeout(() => $('input[name=title]', d)?.focus(), 30);
  $('#itemForm', d).onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target;
    const fd = new FormData();
    const title = form.title.value.trim();
    if (!title) { $('#formErr', d).textContent = 'Add a title first.'; form.title.focus(); return; }
    fd.set('type', type);
    fd.set('title', title);
    fd.set('body', form.body.value);
    if (form.url) fd.set('url', form.url.value.trim());
    if (form.status) fd.set('status', form.status.value);
    if (form.assignee_id) fd.set('assignee_id', form.assignee_id.value);
    if (form.due_date) fd.set('due_date', form.due_date.value);
    fd.set('tags', JSON.stringify(form.tags.value.split(',').map((s) => s.trim()).filter(Boolean)));
    fd.set('disabilities', JSON.stringify($$('[data-dis][aria-pressed=true]', d).map((b) => b.dataset.dis)));
    const picked = $$('[data-feat][aria-pressed=true]', d).map((b) => b.dataset.feat);
    // only send features when the member picked some (or cleared their own picks), so AI tags aren't wiped
    if (d.dataset.featTouched) fd.set('features', JSON.stringify(picked));
    const file = form.file?.files[0];
    if (file && file.size > (state.me.maxFileMb || 20) * 1024 * 1024) {
      $('#formErr', d).textContent = `That PDF is ${(file.size / 1048576).toFixed(1)} MB; the limit is ${state.me.maxFileMb} MB. Add the link instead, or compress the PDF.`;
      return;
    }
    if (file) fd.set('file', file);
    const btn = $('button[type=submit]', d); btn.disabled = true; btn.textContent = 'Saving…';
    try {
      const saved = await api(editing ? `/api/items/${it.id}` : '/api/items', { method: editing ? 'PUT' : 'POST', body: fd });
      toast(editing ? 'Changes saved' : 'Added. The team can see it now.');
      openItem(saved.id);
    } catch (err) {
      $('#formErr', d).textContent = err.message; btn.disabled = false; btn.textContent = editing ? 'Save changes' : 'Add to the hub';
    }
  };
}

// ---------- live updates ----------
// Instant push (Server-Sent Events) when the server supports it, plus a light poll that
// works everywhere (on Vercel the poll is the only channel).
let es; let refreshTimer; let pollTimer; let pulse = null;

function scheduleRefresh(itemId) {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(async () => {
    await loadShared().catch(() => {});
    $$('.nav .count').forEach((c, idx) => { const k = COUNT_KEY[NAV.filter(([n]) => COUNT_KEY[n])[idx]?.[0]]; if (k) c.textContent = state.stats[k] ?? ''; });
    if (!$('#view input.search:focus') && !document.querySelector('#view textarea:focus, #view select:focus')) renderView();
    renderSideFeed();
    const d = dlg;
    if (state.openId && d?.open && !$('#itemForm') && !$('#cBody:focus') && (itemId === undefined || itemId === state.openId)) openItem(state.openId);
  }, 400);
}

const ACTION_TOAST = { created: (a) => `${a.user_name} added ${an(a.item_type || 'item')}: ${a.item_title}`, commented: (a) => `${a.user_name} commented on ${a.item_title}`, joined: (a) => `${a.user_name} joined the hub` };

async function poll() {
  try {
    const p = await api(`/api/pulse${pulse ? `?since=${pulse.act}` : ''}`);
    if (pulse) {
      (p.recent || []).forEach((a) => { if (a.user_name && a.user_name !== state.me.name && ACTION_TOAST[a.action] && !state.me.live) toast(ACTION_TOAST[a.action](a)); });
      if (p.dig !== pulse.dig && !state.me.live) toast('A new digest was published');
      if (p.act !== pulse.act || p.dig !== pulse.dig || p.pending !== pulse.pending || p.upd !== pulse.upd) scheduleRefresh();
    }
    pulse = p;
    if (!state.me.live) setLive(true);
  } catch { if (!state.me.live) setLive(false); }
}

function connectLive() {
  es?.close(); clearInterval(pollTimer); pulse = null;
  poll();
  pollTimer = setInterval(() => { if (!document.hidden) poll(); }, state.me.live ? 20000 : 6000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && state.me) poll(); });
  if (!state.me.live) return;
  es = new EventSource('/api/events');
  es.onopen = () => { setLive(true); };
  es.onerror = () => { setLive(false); };
  es.onmessage = (m) => {
    const e = JSON.parse(m.data);
    const mine = e.by === state.me?.name;
    if (!mine && e.by) {
      if (e.event === 'item' && e.action === 'created') toast(`${e.by} added ${an(e.type)}: ${e.title}`);
      else if (e.event === 'item' && e.action === 'commented') toast(`${e.by} commented on ${e.title}`);
      else if (e.event === 'digest') toast(`${e.by} published a new digest`);
      else if (e.event === 'member') toast(`${e.by} joined the hub`);
    }
    scheduleRefresh(e.itemId);
  };
}
function setLive(on) {
  if (state.live === on) return;
  state.live = on;
  $$('.live-dot').forEach((d) => d.classList.toggle('off', !on));
  const t = $('#liveLabel'); if (t) t.innerHTML = `<span class="live-dot ${on ? '' : 'off'}"></span>${on ? 'Live' : 'Reconnecting'}`;
}

window.addEventListener('hashchange', () => { if (state.me) { render(); $('#main')?.focus({ preventScroll: true }); } });
boot();
