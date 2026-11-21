// AI Home Sys — 3D house simulator
import * as THREE from '../vendor/three-bundle.js';
import { ROOMS, roomById, roomAt, SPOTS, DOORS, pathBetween, buildHouse } from './house.js';
import { TYPES, PROFILES, CONDITIONS, composeProfile, ACTIONS, SCENARIOS, isNight, defaultLayout } from './catalog.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (min) => { const m = ((Math.floor(min) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const toMin = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); };
const clone = (o) => JSON.parse(JSON.stringify(o));

// ---------------- state ----------------
const S = {
  me: null,
  layout: null, base: null, savedJson: '', updatedBy: null,
  tab: 'control', profile: 'elderly', sound: true,
  clock: 6 * 60 + 55, speed: 1, paused: false,
  dev: {}, // device states by id
  alerts: [], log: [],
  selected: null, placing: null, editingRule: null,
  wallsLow: true, labels: false, coverage: false,
  hazards: [], scenario: null,
};
const R = { // resident
  x: SPOTS.bed.x, z: SPOTS.bed.z, room: 'bedroom', pose: 'lying', spot: 'bed', path: [], plan: [], waitUntil: null,
  fallen: false, fallAt: null, fallDetected: false, fallMonitorFired: false, activity: 'sleeping',
};
const dirty = () => JSON.stringify(S.layout) !== S.savedJson;
const item = (id) => S.layout.items.find((x) => x.id === id);
const roomName = (id) => roomById[id]?.name || 'outside';
const customResident = (key) => (S.layout?.residents || []).find((r) => `custom:${r.id}` === key);
const profile = () => {
  const c = customResident(S.profile);
  if (c) return composeProfile(c.name, c.conds);
  return PROFILES[S.profile] || PROFILES.none;
};

// ---------------- API ----------------
async function api(path, opts = {}) {
  const init = { credentials: 'same-origin', ...opts };
  if (opts.json !== undefined) { init.method = init.method || 'POST'; init.headers = { 'Content-Type': 'application/json' }; init.body = JSON.stringify(opts.json); }
  const res = await fetch(path, init);
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (res.status === 401) { location.href = '/'; throw new Error('Please log in'); }
  if (!res.ok) { const e = new Error(data?.error || `Request failed (${res.status})`); e.status = res.status; throw e; }
  return data;
}

// ---------------- three.js scene ----------------
const host = $('#scene');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
host.append(renderer.domElement);
const labelRenderer = new THREE.CSS2DRenderer();
labelRenderer.domElement.className = 'labels';
host.append(labelRenderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
camera.position.set(6, 13.5, 15.5);
const controls = new THREE.OrbitControls(camera, labelRenderer.domElement);
controls.target.set(6, 0, 4.3);
controls.maxPolarAngle = 1.38; controls.minDistance = 4; controls.maxDistance = 32;
controls.enableDamping = true;

const hemi = new THREE.HemisphereLight('#ffffff', '#b8c4c0', 1.6);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff6e6', 1.8);
sun.position.set(-6, 14, -4); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 });
sun.target.position.set(6, 0, 4.5); scene.add(sun, sun.target);

let house; let itemsGroup = new THREE.Group(); const meshes = {}; scene.add(itemsGroup);
const hazardGroup = new THREE.Group(); scene.add(hazardGroup);
const roomLabels = [];

function buildStatic() {
  if (house) scene.remove(house.group);
  house = buildHouse(THREE, S.wallsLow ? 1.05 : 2.6);
  scene.add(house.group);
  roomLabels.forEach((l) => l.removeFromParent());
  roomLabels.length = 0;
  for (const r of ROOMS) {
    const div = document.createElement('div'); div.className = 'room-lbl'; div.textContent = r.name;
    const o = new THREE.CSS2DObject(div); o.position.set((r.x1 + r.x2) / 2, 0.05, r.id === 'hall' ? 4.75 : (r.z1 + r.z2) / 2 + 0.2);
    scene.add(o); roomLabels.push(o);
  }
  updateFrontDoor();
}

function resize() {
  const w = host.clientWidth; const h = host.clientHeight;
  renderer.setSize(w, h); labelRenderer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(host);

// ---------------- items (devices + sensors) ----------------
const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });

function makeItem(it) {
  const t = TYPES[it.type];
  const g = new THREE.Group();
  g.userData = { itemId: it.id };
  const parts = {};
  const add = (m) => { m.userData.itemId = it.id; m.castShadow = false; g.add(m); return m; };
  const y = it.y ?? t.y;
  switch (it.type) {
    case 'light': {
      parts.bulb = add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), mat('#fff7d6', { emissive: '#000' })));
      parts.bulb.position.y = y;
      parts.light = new THREE.PointLight('#ffd98a', 0, 7, 1.4); parts.light.position.y = y - 0.2; g.add(parts.light);
      break;
    }
    case 'lock': parts.box = add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.26, 0.16), mat(t.color))); parts.box.position.y = y; break;
    case 'ac': {
      parts.box = add(new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.28, 0.22), mat('#f4f6f7'))); parts.box.position.y = y;
      parts.glow = add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 0.02), mat('#5aa9e6', { emissive: '#000' })));
      parts.glow.position.set(0, y - 0.1, 0.12);
      g.rotation.y = -THREE.MathUtils.degToRad((it.rot || 0) - 90);
      break;
    }
    case 'fan': {
      parts.hub = add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 12), mat('#ddd'))); parts.hub.position.y = y;
      parts.blades = new THREE.Group(); parts.blades.position.y = y - 0.05;
      for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.015, 0.12), mat('#8fb8b2')); b.position.x = 0.45; const p = new THREE.Group(); p.rotation.y = i * Math.PI / 2; p.add(b); b.userData.itemId = it.id; parts.blades.add(p); }
      g.add(parts.blades);
      break;
    }
    case 'curtain': {
      const alongX = it.z < 0.5 || it.z > 8.5;
      parts.alongX = alongX;
      parts.left = add(new THREE.Mesh(new THREE.BoxGeometry(1, 0.9, 0.05), mat(t.color)));
      parts.right = add(new THREE.Mesh(new THREE.BoxGeometry(1, 0.9, 0.05), mat(t.color)));
      if (!alongX) g.rotation.y = Math.PI / 2;
      parts.left.position.y = parts.right.position.y = y;
      break;
    }
    case 'tv': {
      parts.box = add(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.85, 0.06), mat('#22282e'))); parts.box.position.y = y;
      parts.screen = add(new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.76), mat('#0b0f12', { emissive: '#000' })));
      parts.screen.position.set(0, y, -0.035); parts.screen.rotation.y = Math.PI;
      break;
    }
    case 'plug': parts.box = add(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.08), mat('#f4f6f7'))); parts.box.position.y = y;
      parts.dot = add(new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), mat('#2f7d4f', { emissive: '#2f7d4f' }))); parts.dot.position.set(0, y + 0.05, -0.045); break;
    case 'speaker': parts.box = add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.24, 20), mat('#16302e'))); parts.box.position.y = y;
      parts.ring = add(new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.015, 8, 24), mat('#5fd0e0', { emissive: '#000' }))); parts.ring.rotation.x = Math.PI / 2; parts.ring.position.y = y + 0.13; break;
    case 'strobe': parts.box = add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat('#ff4d4d', { emissive: '#000', transparent: true, opacity: 0.9 })));
      parts.box.rotation.x = Math.PI; parts.box.position.y = y; parts.light = new THREE.PointLight('#ff2a2a', 0, 9, 1.2); parts.light.position.y = y - 0.3; g.add(parts.light); break;
    case 'vibe': parts.box = add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.32), mat('#9b59b6'))); parts.box.position.y = y; break;
    default: { // sensors
      const geo = {
        motion: () => new THREE.SphereGeometry(0.11, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
        door: () => new THREE.BoxGeometry(0.08, 0.22, 0.08),
        camera: () => new THREE.BoxGeometry(0.22, 0.14, 0.14),
        smoke: () => new THREE.CylinderGeometry(0.15, 0.15, 0.06, 20),
        gas: () => new THREE.BoxGeometry(0.14, 0.18, 0.08),
        water: () => new THREE.CylinderGeometry(0.09, 0.09, 0.04, 16),
        bed: () => new THREE.BoxGeometry(0.6, 0.02, 0.4),
        panic: () => new THREE.CylinderGeometry(0.07, 0.07, 0.05, 16),
        doorbell: () => new THREE.BoxGeometry(0.06, 0.14, 0.09),
      }[it.type]();
      parts.box = add(new THREE.Mesh(geo, mat('#f4f6f7', { emissive: '#000' })));
      parts.box.position.y = y;
      if (it.type === 'motion') parts.box.rotation.x = Math.PI;
      parts.dot = add(new THREE.Mesh(new THREE.SphereGeometry(it.type === 'bed' ? 0.05 : 0.045, 10, 8), mat(t.color, { emissive: t.color, emissiveIntensity: 0.6 })));
      parts.dot.position.y = y + (it.type === 'motion' ? -0.1 : 0.09);
      if (it.type === 'camera') {
        const a = THREE.MathUtils.degToRad(it.rot || 0);
        const lens = add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 12), mat('#111')));
        lens.rotation.z = Math.PI / 2; lens.position.set(0.13, y, 0); parts.box.add(lens); lens.position.set(0.13, 0, 0);
        parts.box.rotation.y = -a;
      }
      // coverage on the floor
      if (it.type === 'motion' || it.type === 'camera') {
        const fov = THREE.MathUtils.degToRad(it.fov ?? t.fov ?? 360);
        const range = it.type === 'motion' ? (it.radius ?? t.radius) : (it.range ?? t.range);
        const a = THREE.MathUtils.degToRad(it.rot || 0);
        const shape = it.type === 'motion'
          ? new THREE.CircleGeometry(range, 40)
          : new THREE.CircleGeometry(range, 40, -a - fov / 2, fov);
        parts.cover = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color: it.type === 'motion' ? '#0e7c74' : '#2b5f9e', transparent: true, opacity: 0.08, depthWrite: false }));
        parts.cover.rotation.x = -Math.PI / 2; parts.cover.position.y = 0.015 + (it.type === 'camera' ? 0.003 : 0);
        parts.cover.renderOrder = 1;
        g.add(parts.cover);
      }
    }
  }
  // selection ring
  parts.sel = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 32), new THREE.MeshBasicMaterial({ color: '#f2c230', transparent: true, opacity: 0.95, depthWrite: false }));
  parts.sel.rotation.x = -Math.PI / 2; parts.sel.position.y = 0.03; parts.sel.visible = false; g.add(parts.sel);
  // clickable proxy (bigger hit area)
  const hit = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = y; hit.userData.itemId = it.id; g.add(hit);
  // label
  const div = document.createElement('div'); div.className = `item-lbl ${t.group}`; div.textContent = it.name;
  parts.label = new THREE.CSS2DObject(div); parts.label.position.y = y + 0.35; g.add(parts.label);

  g.position.set(it.x, 0, it.z);
  return { g, parts, flashUntil: 0 };
}

function rebuildItems() {
  scene.remove(itemsGroup);
  itemsGroup.traverse((o) => { if (o.isCSS2DObject) o.element.remove(); });
  itemsGroup = new THREE.Group(); scene.add(itemsGroup);
  for (const k of Object.keys(meshes)) delete meshes[k];
  for (const it of S.layout.items) {
    if (!(it.id in S.dev) && TYPES[it.type]) S.dev[it.id] = clone(TYPES[it.type].state || {});
    if (!TYPES[it.type]) continue;
    const m = makeItem(it); meshes[it.id] = m; itemsGroup.add(m.g);
    applyDeviceVisual(it.id);
  }
  refreshItemVisibility();
}

function refreshItemVisibility() {
  for (const [id, m] of Object.entries(meshes)) {
    const sel = S.selected === id;
    m.parts.sel.visible = sel;
    if (m.parts.cover) m.parts.cover.visible = S.coverage || sel || S.tab === 'edit';
    m.parts.label.visible = S.labels || sel || m.flashUntil > performance.now();
  }
}

function applyDeviceVisual(id) {
  const it = item(id); const m = meshes[id]; if (!it || !m) return;
  const st = S.dev[id] || {}; const p = m.parts;
  switch (it.type) {
    case 'light': p.bulb.material.emissive.set(st.on ? '#ffcf66' : '#000'); p.bulb.material.emissiveIntensity = st.on ? 2 : 0; p.light.intensity = st.on ? 6 : 0; break;
    case 'lock': p.box.material.color.set(st.locked ? '#c4472f' : '#2f9e5a'); updateFrontDoor(); break;
    case 'ac': p.glow.material.emissive.set(st.on ? '#5aa9e6' : '#000'); p.glow.material.emissiveIntensity = st.on ? 2 : 0; break;
    case 'tv': p.screen.material.emissive.set(st.on ? '#6fb3ff' : '#000'); p.screen.material.emissiveIntensity = st.on ? 1.2 : 0; break;
    case 'plug': p.dot.material.color.set(st.on ? '#2f9e5a' : '#c4472f'); p.dot.material.emissive.set(st.on ? '#2f9e5a' : '#c4472f'); break;
    case 'curtain': {
      const w = st.open ? 0.35 : 1.25;
      for (const [side, mesh] of [[-1, p.left], [1, p.right]]) {
        mesh.scale.x = w; mesh.position.x = side * (st.open ? 1.25 : 0.63);
      }
      break;
    }
    default:
  }
}

function updateFrontDoor() {
  if (!house || !S.layout) return;
  const lock = S.layout.items.find((x) => x.type === 'lock');
  const open = lock ? !S.dev[lock.id]?.locked && S.doorOpen : S.doorOpen;
  house.doorPivot.rotation.y = open ? -1.25 : 0;
}

// ---------------- resident ----------------
const resident = new THREE.Group(); scene.add(resident);
let residentParts = {};
function buildResident() {
  resident.clear();
  const p = profile();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.75, 6, 14), mat('#2b6f8f'));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 14), mat('#d9a77f'));
  body.castShadow = head.castShadow = true;
  const person = new THREE.Group(); person.add(body, head);
  body.position.y = 0.6; head.position.y = 1.2;
  if (p.elderly) { const hair = new THREE.Mesh(new THREE.SphereGeometry(0.165, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2.2), mat('#d9d9d9')); hair.position.y = 1.21; person.add(hair); }
  if (p.blind && !p.wheelchair) {
    const cane = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.1, 8), mat('#ffffff'));
    cane.position.set(0.3, 0.5, 0.15); cane.rotation.z = -0.35;
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.18, 8), mat('#c4472f')); tip.position.y = -0.5; cane.add(tip);
    person.add(cane);
  }
  resident.add(person);
  residentParts = { person, body, head };
  if (p.wheelchair) {
    const chair = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), mat('#333')); seat.position.y = 0.48;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.5), mat('#333')); back.position.set(-0.25, 0.72, 0);
    chair.add(seat, back);
    for (const z of [-0.29, 0.29]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.03, 8, 24), mat('#555')); w.position.set(-0.05, 0.3, z); chair.add(w); }
    resident.add(chair); residentParts.chair = chair;
  }
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 32), new THREE.MeshBasicMaterial({ color: '#c4472f', transparent: true, opacity: 0.9, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; ring.visible = false; resident.add(ring); residentParts.alarm = ring;
  applyPose();
}
function applyPose() {
  const { person, chair, alarm } = residentParts;
  if (!person) return;
  person.rotation.set(0, 0, 0); person.position.set(0, 0, 0);
  if (R.fallen) { person.rotation.z = Math.PI / 2; person.position.set(0.75, 0.2, 0); if (chair) chair.visible = false; }
  else if (R.pose === 'lying') { person.rotation.z = Math.PI / 2; person.position.set(0.7, 0.55, 0); if (chair) chair.visible = false; }
  else if (R.pose === 'sitting' || chair) { person.position.y = -0.18; if (chair) chair.visible = true; }
  else if (chair) chair.visible = true;
  alarm.visible = R.fallen;
  resident.position.set(R.x, 0, R.z);
}

function goTo(target, label) {
  if (R.fallen) return;
  const wasInBed = R.pose === 'lying' && R.spot === 'bed';
  R.path = pathBetween({ x: R.x, z: R.z }, target);
  R.pose = 'walking'; R.spot = null; R.activity = label ? `walking to ${label}` : 'walking';
  R.target = target;
  if (wasInBed) S.layout.items.filter((x) => x.type === 'bed' && roomAt(x.x, x.z)?.id === 'bedroom').forEach((s) => fireSensor(s, 'resident got out of bed'));
  applyPose();
}
function goToSpot(spotId) {
  const s = SPOTS[spotId]; if (!s) return;
  R.nextSpot = spotId; goTo(s, `the ${roomName(s.room).toLowerCase()}`);
}

const sensorActive = {}; // edge triggering for motion/door
let lastFrame = performance.now();
function stepResident(dt) {
  if (R.fallen || !R.path.length) return;
  const speed = profile().speed;
  let remaining = speed * dt;
  while (remaining > 0 && R.path.length) {
    const t = R.path[0]; const dx = t.x - R.x; const dz = t.z - R.z; const d = Math.hypot(dx, dz);
    if (d <= remaining) { R.x = t.x; R.z = t.z; remaining -= d; R.path.shift(); } else { R.x += (dx / d) * remaining; R.z += (dz / d) * remaining; remaining = 0; resident.rotation.y = Math.atan2(-dz, dx); }
  }
  if (!R.path.length) {
    const s = SPOTS[R.nextSpot];
    if (s) { R.spot = R.nextSpot; R.pose = s.pose; R.activity = s.label; if (s.pose === 'lying') resident.rotation.y = 0; }
    else { R.pose = 'standing'; R.activity = `standing in the ${roomName(roomAt(R.x, R.z)?.id).toLowerCase()}`; }
    R.nextSpot = null;
    if (R.plan.length) {
      const done = R.plan.shift();
      if (R.plan.length) { if (done.wait) R.waitUntil = S.clock + done.wait; else goToSpot(R.plan[0].spot); }
      else if (S.scenario === 'night') { S.scenario = null; log('Night trip finished — back in bed', 'scenario'); }
    }
  }
  R.room = roomAt(R.x, R.z)?.id || null;
  applyPose();
  checkPresenceSensors();
}

function checkPresenceSensors() {
  for (const it of S.layout.items) {
    if (it.type !== 'motion' && it.type !== 'door') continue;
    const d = Math.hypot(it.x - R.x, it.z - R.z);
    let inside;
    if (it.type === 'motion') inside = d <= (it.radius ?? TYPES.motion.radius) && roomAt(it.x, it.z)?.id === R.room && !R.fallen;
    else inside = d < 0.75;
    if (inside && !sensorActive[it.id]) fireSensor(it, it.type === 'motion' ? `movement in the ${roomName(R.room).toLowerCase()}` : 'someone passed the door');
    sensorActive[it.id] = inside;
  }
}

// ---------------- events, rules, effects ----------------
function log(text, kind = 'info') {
  S.log.unshift({ t: S.clock, text, kind });
  if (S.log.length > 200) S.log.pop();
  if (S.tab === 'log') renderLog(); else if (S.tab === 'scenarios') renderMiniLog();
  const strip = $('#lastEvent'); if (strip) { strip.textContent = `${fmt(S.clock)}  ${text}`; strip.dataset.kind = kind; }
}

function flashItem(id) { const m = meshes[id]; if (!m) return; m.flashUntil = performance.now() + 2500; refreshItemVisibility(); }

function fireSensor(it, why) {
  flashItem(it.id);
  if (it.type === 'motion' || it.type === 'door') S.lastMotion = S.clock;
  log(`${it.name}: ${why}`, ['camera', 'smoke', 'gas', 'water', 'panic'].includes(it.type) ? 'alarm' : 'sensor');
  runRules((w) => (w.type === 'sensor' && w.target === it.id) || (w.type === 'sensorType' && w.target === it.type));
}

function runRules(match) {
  for (const r of S.layout.rules) {
    if (!r.enabled || !match(r.when)) continue;
    if (r.night && !isNight(S.clock)) continue;
    log(`Rule "${r.name}" ran`, 'rule');
    for (const a of r.then) doAction(a, `rule "${r.name}"`);
  }
}

function doAction(a, by) {
  switch (a.do) {
    case 'on': case 'off': case 'open': case 'close': case 'lock': case 'unlock': {
      const it = item(a.target);
      if (!it) { log(`Rule action skipped: the device it controls was removed`, 'warn'); return; }
      const st = { on: { on: true }, off: { on: false }, open: { open: true }, close: { open: false }, lock: { locked: true }, unlock: { locked: false } }[a.do];
      setDevice(it.id, st, by); break;
    }
    case 'allLights': S.layout.items.filter((x) => x.type === 'light').forEach((x) => setDevice(x.id, { on: true }, by, true)); log(`All lights turned on (${by})`, 'device'); break;
    case 'allLightsOff': S.layout.items.filter((x) => x.type === 'light').forEach((x) => setDevice(x.id, { on: false }, by, true)); log(`All lights turned off (${by})`, 'device'); break;
    case 'notify': notify(a.text || 'Alert', a.urgent); break;
    case 'announce': announce(a.text || ''); break;
    case 'flash': flashStrobes(); break;
    case 'vibrate': vibrate(); break;
    default:
  }
}

function setDevice(id, st, by, quiet) {
  const it = item(id); if (!it) return;
  const before = JSON.stringify(S.dev[id]);
  S.dev[id] = { ...(S.dev[id] || {}), ...st };
  if (it.type === 'lock') S.doorOpen = !S.dev[id].locked && S.doorOpen;
  applyDeviceVisual(id); flashItem(id);
  if (!quiet && before !== JSON.stringify(S.dev[id])) log(`${it.name} ${stateWord(it)} (${by})`, 'device');
  if (S.tab === 'control') renderDevices();
}
const stateWord = (it) => {
  const st = S.dev[it.id] || {};
  if (it.type === 'lock') return st.locked ? 'locked' : 'unlocked';
  if (it.type === 'curtain') return st.open ? 'opened' : 'closed';
  return st.on ? 'turned on' : 'turned off';
};

let captionTimer;
function announce(text) {
  const p = profile();
  const speakers = S.layout.items.filter((x) => x.type === 'speaker');
  const cap = $('#caption');
  cap.innerHTML = `<b>${p.speak ? 'Speaker' : p.blind ? 'Vibration' : 'Screen'}:</b> ${esc(text)}`; cap.hidden = false;
  clearTimeout(captionTimer); captionTimer = setTimeout(() => { cap.hidden = true; }, 6000);
  speakers.forEach((s) => pulse(s.id, 'ring'));
  if (p.deaf && p.blind) { vibrate(); log(`Deafblind resident: "${text}" sent as vibration + to the caregiver's phone (no sound or screen)`, 'effect'); return; }
  if (p.deaf) { flashStrobes(); log(`Shown on screens + flashing lights: "${text}"`, 'effect'); return; }
  if (!speakers.length) { log(`No smart speaker in the house — announcement shown on screen only: "${text}"`, 'warn'); return; }
  log(`Speaker: "${text}"`, 'effect');
  if (S.sound && p.speak && 'speechSynthesis' in window) {
    const u = new SpeechSynthesisUtterance(text); u.rate = 1; speechSynthesis.cancel(); speechSynthesis.speak(u);
  }
}

const pulses = [];
function pulse(id, part) { const m = meshes[id]; if (m) pulses.push({ m, part, until: performance.now() + 2500 }); }

let strobeUntil = 0;
function flashStrobes() {
  const strobes = S.layout.items.filter((x) => x.type === 'strobe');
  if (!strobes.length) { log('No flashing alert lights installed — a deaf resident would miss this alert', 'warn'); return; }
  strobeUntil = performance.now() + 4000;
  log(`Flashing alert lights: ${strobes.map((s) => s.name).join(', ')}`, 'effect');
}
let vibeUntil = 0;
function vibrate() {
  const pads = S.layout.items.filter((x) => x.type === 'vibe');
  if (!pads.length) { log('No vibration pad installed', 'warn'); return; }
  vibeUntil = performance.now() + 4000; log('Vibration pad buzzing', 'effect');
}

function notify(text, urgent) {
  S.alerts.unshift({ id: Date.now() + Math.random(), t: S.clock, text, urgent, ack: false });
  log(`Caregiver notified: ${text}`, urgent ? 'alarm' : 'notify');
  const p = profile();
  if (urgent && p.deaf) { if (!p.blind) flashStrobes(); vibrate(); }
  renderPhone();
  const phone = $('#phone'); phone.classList.remove('ring'); void phone.offsetWidth; phone.classList.add('ring');
}

// ---------------- monitors (fall, inactivity, routine, time rules) ----------------
function onMinute(prev, now) {
  // time-based rules and routine
  for (let m = Math.floor(prev) + 1; m <= Math.floor(now); m++) {
    const hhmm = fmt(m);
    runRules((w) => w.type === 'time' && w.at === hhmm);
    if (!S.scenario && !R.fallen && !R.plan.length) {
      const step = (S.layout.routine || []).find((r) => r.at === hhmm);
      if (step) goToSpot(step.spot);
    }
    if (R.waitUntil !== null && m >= R.waitUntil) { R.waitUntil = null; if (R.plan.length) goToSpot(R.plan[0].spot); }
    // missed routine check
    if (hhmm === S.layout.settings.wakeBy && R.spot === 'bed' && !R.fallen) {
      const bedSensors = S.layout.items.filter((x) => x.type === 'bed');
      const bedroomMotion = S.layout.items.filter((x) => x.type === 'motion' && roomAt(x.x, x.z)?.id === 'bedroom');
      if (bedSensors.length || bedroomMotion.length) {
        notify(`Resident hasn't got up by ${hhmm} (usually up at 07:00) — please check on them`, true);
        announce('Good morning. Are you feeling okay? Your caregiver has been informed.');
      } else log(`Missed routine NOT detected: no bed sensor or bedroom motion sensor installed`, 'warn');
    }
    // fall: no-movement monitor
    if (R.fallen && !R.fallDetected && !R.fallMonitorFired && m - R.fallAt >= S.layout.settings.inactivityMin) {
      R.fallMonitorFired = true;
      const hasMotion = S.layout.items.some((x) => x.type === 'motion');
      if (hasMotion) {
        notify(`No movement for ${S.layout.settings.inactivityMin} min — last seen in the ${roomName(R.room).toLowerCase()}. Possible fall.`, true);
        R.fallDetected = true;
      } else log('Fall NOT detected: no camera saw it and there are no motion sensors for the no-movement monitor', 'warn');
    }
  }
}

function camerasSeeing(x, z) {
  const room = roomAt(x, z)?.id;
  return S.layout.items.filter((c) => {
    if (c.type !== 'camera' || roomAt(c.x, c.z)?.id !== room) return false;
    const d = Math.hypot(x - c.x, z - c.z);
    if (d > (c.range ?? TYPES.camera.range)) return false;
    const ang = Math.atan2(z - c.z, x - c.x);
    const dir = THREE.MathUtils.degToRad(c.rot || 0);
    let diff = Math.abs(((ang - dir + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    return diff <= THREE.MathUtils.degToRad((c.fov ?? TYPES.camera.fov) / 2);
  });
}

// ---------------- scenarios ----------------
function addHazard(kind, room) {
  const r = roomById[room];
  const g = new THREE.Group(); g.userData.kind = kind;
  if (kind === 'water') {
    const puddle = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshStandardMaterial({ color: '#3b8fd6', transparent: true, opacity: 0.55, roughness: 0.05 }));
    puddle.rotation.x = -Math.PI / 2; puddle.position.set(6.9, 0.012, 6.6); puddle.scale.setScalar(0.2); g.add(puddle); g.userData.grow = puddle;
  } else {
    const color = kind === 'smoke' ? '#6d6d6d' : '#9fd36b';
    for (let i = 0; i < 26; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.25 + Math.random() * 0.35, 10, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, depthWrite: false }));
      p.position.set(8.8 + (Math.random() - 0.5) * 1.2, 0.9 + Math.random() * 0.4, 0.7 + Math.random() * 0.6);
      p.userData.v = { x: (Math.random() - 0.5) * 0.5, y: 0.25 + Math.random() * 0.3, z: Math.random() * 0.4 };
      g.add(p);
    }
    if (kind === 'smoke') { const fire = new THREE.PointLight('#ff7a1a', 4, 4, 1.5); fire.position.set(8.8, 1.2, 0.5); g.add(fire); g.userData.fire = fire; }
  }
  hazardGroup.add(g);
  S.hazards.push({ kind, room, g, started: performance.now() });
  return r;
}

function detectHazard(kind, room, delayMs, label) {
  setTimeout(() => {
    if (!S.hazards.some((h) => h.kind === kind)) return;
    const sensors = S.layout.items.filter((x) => x.type === kind && roomAt(x.x, x.z)?.id === room);
    if (!sensors.length) { log(`${label} NOT detected: no ${TYPES[kind].label.toLowerCase()} in the ${roomName(room).toLowerCase()}`, 'warn'); return; }
    sensors.forEach((s) => fireSensor(s, `${label.toLowerCase()} detected`));
  }, delayMs);
}

function runScenario(id) {
  resetScenario(true);
  S.scenario = id;
  const sc = SCENARIOS.find((s) => s.id === id);
  log(`Scenario started: ${sc.label}`, 'scenario');
  switch (id) {
    case 'fall': {
      if (R.pose === 'lying' && R.spot === 'bed') { R.x = 3.8; R.z = 7; }
      R.path = []; R.fallen = true; R.fallAt = Math.floor(S.clock); R.fallDetected = false; R.fallMonitorFired = false;
      R.pose = 'fallen'; R.spot = null; R.activity = 'on the floor after a fall'; R.room = roomAt(R.x, R.z)?.id;
      applyPose();
      const cams = camerasSeeing(R.x, R.z);
      setTimeout(() => {
        if (!R.fallen) return;
        if (cams.length) { R.fallDetected = true; cams.forEach((c, i) => setTimeout(() => fireSensor(c, 'fall detected (pose model)'), i * 300)); }
        else log(`No camera can see the ${roomName(R.room).toLowerCase()} spot where he fell — waiting for the no-movement monitor (${S.layout.settings.inactivityMin} min)`, 'warn');
      }, 1500);
      break;
    }
    case 'fire': addHazard('smoke', 'kitchen'); detectHazard('smoke', 'kitchen', 2500, 'Smoke');
      setTimeout(() => { if (S.scenario === 'fire' && !R.fallen) goToSpot('entrance'); }, 4500);
      setTimeout(() => { if (S.scenario === 'fire') { S.doorOpen = true; updateFrontDoor(); } }, 9000); break;
    case 'gas': addHazard('gas', 'kitchen'); detectHazard('gas', 'kitchen', 2500, 'Gas'); break;
    case 'water': addHazard('water', 'bathroom'); detectHazard('water', 'bathroom', 3000, 'Water leak'); break;
    case 'panic': {
      const btn = S.layout.items.filter((x) => x.type === 'panic');
      if (!btn.length) log('No panic button installed — the resident has no way to call for help', 'warn');
      else setTimeout(() => btn.forEach((b) => fireSensor(b, 'pressed by the resident')), 800);
      break;
    }
    case 'missed': {
      Object.assign(R, { x: SPOTS.bed.x, z: SPOTS.bed.z, pose: 'lying', spot: 'bed', path: [], plan: [], activity: 'still in bed', room: 'bedroom' });
      resident.rotation.y = 0; applyPose();
      S.clock = toMin(S.layout.settings.wakeBy) - 12; lastMinuteCheck = S.clock; setSpeed(1);
      log(`Clock set to ${fmt(S.clock)}. He normally gets up at 07:00; the alert is due at ${S.layout.settings.wakeBy}.`, 'scenario');
      break;
    }
    case 'night': {
      Object.assign(R, { x: SPOTS.bed.x, z: SPOTS.bed.z, pose: 'lying', spot: 'bed', path: [], activity: 'sleeping', room: 'bedroom' });
      resident.rotation.y = 0; applyPose();
      S.layout.items.filter((x) => x.type === 'light').forEach((l) => setDevice(l.id, { on: false }, 'night', true));
      S.clock = 2 * 60 + 28; lastMinuteCheck = S.clock; setSpeed(1);
      R.plan = [{ spot: 'bedside' }, { spot: 'toilet', wait: 5 }, { spot: 'bed' }];
      setTimeout(() => goToSpot('bedside'), 1500);
      break;
    }
    case 'doorbell': {
      const bells = S.layout.items.filter((x) => x.type === 'doorbell');
      if (!bells.length) log('No doorbell installed', 'warn');
      else bells.forEach((b) => fireSensor(b, 'ding-dong'));
      break;
    }
    default:
  }
  renderAll();
}

function resetScenario(silent) {
  S.hazards.forEach((h) => hazardGroup.remove(h.g)); S.hazards = [];
  const wasFallen = R.fallen;
  Object.assign(R, { fallen: false, fallDetected: false, fallMonitorFired: false, plan: [], waitUntil: null });
  if (wasFallen) { R.pose = 'standing'; R.activity = 'back on his feet'; }
  applyPose();
  S.scenario = null; S.doorOpen = false; updateFrontDoor();
  if (!silent) { S.alerts = []; log('Scenario reset', 'scenario'); renderAll(); }
}

// ---------------- commands (typed / voice) ----------------
const TYPE_WORDS = [
  ['light', /\b(lights?|lamps?)\b|نور|النور|لمب|اضاء|إضاء/],
  ['ac', /\b(ac|a\/c|air ?con\w*|aircon)\b|تكييف|التكييف|مكيف/],
  ['fan', /\bfans?\b|مروح/],
  ['curtain', /\b(curtains?|blinds?|shades?)\b|ستار/],
  ['tv', /\b(tv|television|telly)\b|تليفزيون|تلفزيون|التلفاز/],
  ['lock', /\b(door|lock|front door)\b|باب|الباب|قفل/],
  ['plug', /\b(plug|stove|socket)\b|بوتاجاز|فيشة/],
];
const ROOM_WORDS = [
  ['living', /living|lounge|salon|reception|صال|ريسبشن|الصالون|المعيشة/], ['kitchen', /kitchen|مطبخ/], ['bedroom', /bed ?room|نوم/],
  ['bathroom', /bath ?room|toilet|حمام/], ['study', /study|office|مكتب/], ['hall', /hall|corridor|طرقة|الممر/], ['entrance', /entrance|entry|مدخل/],
];
function parseCommand(text) {
  const t = text.toLowerCase();
  if (/\b(help|emergency|sos)\b|الحق|نجدة|ساعدني|النجدة/.test(t)) return { help: true };
  let action = null;
  if (/\b(unlock|let .* in)\b|افتح الباب|فك/.test(t)) action = 'unlock';
  else if (/\block\b|اقفل الباب|قفل/.test(t) && /door|lock|باب|قفل/.test(t)) action = 'lock';
  else if (/\b(open)\b|افتح/.test(t)) action = 'open';
  else if (/\b(close|shut)\b|اقفل|سكر/.test(t)) action = 'close';
  else if (/\b(turn on|switch on|on|start)\b|شغل|ولع|افتح/.test(t)) action = 'on';
  else if (/\b(turn off|switch off|off|stop)\b|اطفي|طفي|وقف|اقفل/.test(t)) action = 'off';
  const type = TYPE_WORDS.find(([, re]) => re.test(t))?.[0];
  const room = ROOM_WORDS.find(([, re]) => re.test(t))?.[0] || (/\b(here|this room)\b|هنا/.test(t) ? R.room : null);
  const all = /\b(all|every)\b|كل/.test(t);
  if (!action || !type) return null;
  let act = action;
  if (type === 'curtain') act = action === 'on' ? 'open' : action === 'off' ? 'close' : action;
  if (type === 'lock') act = ['open', 'on', 'unlock'].includes(action) ? 'unlock' : 'lock';
  if (['light', 'ac', 'fan', 'tv', 'plug'].includes(type)) act = ['on', 'open'].includes(action) ? 'on' : 'off';
  let targets = S.layout.items.filter((x) => x.type === type);
  if (room && !all) targets = targets.filter((x) => roomAt(x.x, x.z)?.id === room || (type === 'lock' && room === 'entrance'));
  else if (!all && targets.length > 1) {
    // no room said: use the device in the resident's current room, if there is one
    const here = targets.filter((x) => roomAt(x.x, x.z)?.id === R.room);
    targets = here;
  }
  return { act, type, targets, room };
}
function runCommand(text, via = 'typed command') {
  const out = $('#cmdResult');
  const p = parseCommand(text);
  let reply;
  if (!p) reply = 'Sorry, I didn\'t understand. Try "turn on the kitchen light" or "افتح الستارة".';
  else if (p.help) { notify('Resident asked for help by voice', true); reply = 'Calling your caregiver now.'; }
  else if (!p.targets.length) reply = `There's no ${TYPES[p.type].label.toLowerCase()} ${p.room ? `in the ${roomName(p.room).toLowerCase()}` : 'in this room'}. Say the room name, e.g. "in the bedroom".`;
  else {
    const st = { on: { on: true }, off: { on: false }, open: { open: true }, close: { open: false }, lock: { locked: true }, unlock: { locked: false } }[p.act];
    p.targets.forEach((x) => setDevice(x.id, st, via));
    if (p.type === 'lock' && p.act === 'unlock') { S.doorOpen = true; updateFrontDoor(); }
    if (p.type === 'lock' && p.act === 'lock') { S.doorOpen = false; updateFrontDoor(); }
    reply = `Done: ${p.targets.map((x) => x.name).join(', ')} ${stateWord(p.targets[0])}.`;
  }
  out.textContent = reply;
  if (via === 'voice' || profile().blind) announce(reply);
}

let recognizer = null;
function startVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const out = $('#cmdResult');
  if (!SR) { out.textContent = 'Voice input needs Chrome or Edge. You can still type commands.'; return; }
  if (profile().noVoiceInput) { out.textContent = 'Voice input is off for a resident with a speech impairment — use the big buttons.'; return; }
  recognizer?.abort();
  recognizer = new SR(); recognizer.lang = $('#voiceLang').value; recognizer.interimResults = false;
  $('#micBtn').setAttribute('aria-pressed', 'true'); out.textContent = 'Listening…';
  recognizer.onresult = (e) => { const said = e.results[0][0].transcript; $('#cmd').value = said; runCommand(said, 'voice'); };
  recognizer.onerror = (e) => { out.textContent = `Voice error: ${e.error}. Check microphone permission.`; };
  recognizer.onend = () => $('#micBtn').setAttribute('aria-pressed', 'false');
  recognizer.start();
}

// ---------------- picking & editing ----------------
const raycaster = new THREE.Raycaster(); const pointer = new THREE.Vector2();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let drag = null; let downAt = null;

function pick(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects([itemsGroup, house.group], true);
  const itemHit = hits.find((h) => h.object.userData.itemId && h.object.visible !== false && !(h.object.parent?.userData?.itemId && h.object.material?.opacity === 0.1));
  const ground = new THREE.Vector3(); raycaster.ray.intersectPlane(floorPlane, ground);
  return { itemId: itemHit?.object.userData.itemId, point: ground };
}

labelRenderer.domElement.addEventListener('pointerdown', (ev) => {
  downAt = { x: ev.clientX, y: ev.clientY };
  if (S.tab !== 'edit' || S.placing) return;
  const { itemId } = pick(ev);
  if (itemId) { drag = { id: itemId, moved: false }; controls.enabled = false; select(itemId); }
});
labelRenderer.domElement.addEventListener('pointermove', (ev) => {
  if (!drag) return;
  const { point } = pick(ev);
  const it = item(drag.id);
  it.x = +Math.min(12.4, Math.max(-0.4, point.x)).toFixed(2); it.z = +Math.min(9.4, Math.max(-0.4, point.z)).toFixed(2);
  meshes[it.id].g.position.set(it.x, 0, it.z); drag.moved = true;
});
window.addEventListener('pointerup', (ev) => {
  const wasDrag = drag; drag = null; controls.enabled = true;
  if (wasDrag?.moved) { renderEditor(); updateSaveBar(); return; }
  if (!downAt || Math.hypot(ev.clientX - downAt.x, ev.clientY - downAt.y) > 6 || ev.target !== labelRenderer.domElement) { downAt = null; return; }
  downAt = null;
  const { itemId, point } = pick(ev);
  if (S.tab === 'edit') {
    if (S.placing) {
      const t = TYPES[S.placing]; const room = roomAt(point.x, point.z);
      const it = { id: `${S.placing}-${Date.now().toString(36)}`, type: S.placing, name: `${room ? room.name : 'Outside'} ${t.label.toLowerCase()}`, x: +point.x.toFixed(2), z: +point.z.toFixed(2) };
      if (S.placing === 'camera') it.rot = 0;
      S.layout.items.push(it); S.dev[it.id] = clone(t.state || {});
      S.placing = null; rebuildItems(); select(it.id); updateSaveBar(); renderEditor();
      return;
    }
    select(itemId || null); return;
  }
  if (itemId) { select(itemId); return; }
  const room = roomAt(point.x, point.z);
  if (room && !R.fallen) { goTo({ x: point.x, z: point.z }, `the ${room.name.toLowerCase()}`); R.nextSpot = null; log(`You sent the resident to the ${room.name.toLowerCase()}`, 'info'); select(null); }
});
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { S.placing = null; select(null); renderEditor(); } });

function select(id) {
  S.selected = id; refreshItemVisibility();
  if (S.tab === 'edit') renderEditor(); else if (id) renderSelectedCard();
  else $('#selCard').hidden = true;
}

// ---------------- UI rendering ----------------
function renderAll() {
  renderTop(); renderTabs();
  ({ control: renderControl, scenarios: renderScenarios, rules: renderRules, edit: renderEditor, log: renderLog })[S.tab]();
  renderPhone(); updateSaveBar();
}

function fillProfileSelect() {
  const own = S.layout?.residents || [];
  if (S.profile.startsWith('custom:') && !customResident(S.profile)) { S.profile = 'elderly'; buildResident(); }
  $('#profile').innerHTML = `<optgroup label="Single disability">${Object.entries(PROFILES).map(([k, p]) => `<option value="${k}">${esc(p.short)}</option>`).join('')}</optgroup>
    ${own.length ? `<optgroup label="Custom residents">${own.map((r) => `<option value="custom:${esc(r.id)}">${esc(r.name)}</option>`).join('')}</optgroup>` : ''}
    <option value="__new">+ Create custom resident…</option>`;
}
function renderTop() {
  fillProfileSelect();
  $('#profile').value = S.profile;
  $$('[data-speed]').forEach((b) => b.setAttribute('aria-pressed', String(!S.paused && Number(b.dataset.speed) === S.speed)));
  $('#pauseBtn').setAttribute('aria-pressed', String(S.paused));
  $('#soundBtn').setAttribute('aria-pressed', String(S.sound));
  $('#wallsBtn').setAttribute('aria-pressed', String(!S.wallsLow));
  $('#labelsBtn').setAttribute('aria-pressed', String(S.labels));
  $('#coverBtn').setAttribute('aria-pressed', String(S.coverage));
}
function renderClock() {
  $('#clock').textContent = fmt(S.clock);
  $('#dayNight').textContent = isNight(S.clock) ? 'Night' : 'Day';
}
function renderTabs() { $$('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === S.tab))); }

function renderControl() {
  if (S.editingResident) return renderResidentForm();
  const p = profile();
  const next = (S.layout.routine || []).map((r) => ({ ...r, m: toMin(r.at) })).find((r) => r.m > S.clock % 1440);
  $('#panel').innerHTML = `
    <section class="card">
      <h2>Resident</h2>
      <p class="big">${esc(R.activity[0].toUpperCase() + R.activity.slice(1))}${R.room ? ` · ${esc(roomName(R.room))}` : ''}</p>
      <p class="muted">${R.fallen ? '<b class="danger">Fallen — waiting for help</b>' : `Next in routine: ${next ? `${next.at} ${esc(SPOTS[next.spot].label)}` : 'sleep'}`}. Click any room on the map to send him there.</p>
      <details><summary>How the home adapts for: ${esc(p.label)}</summary><ul>${p.adapt.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></details>
      <div class="row" style="margin-top:10px"><button class="btn ghost small" id="newRes">Create custom resident</button>
      ${p.custom ? '<button class="btn ghost small" id="editRes">Edit this resident</button>' : ''}</div>
    </section>
    <section class="card">
      <h2>Talk to the house</h2>
      <form id="cmdForm" class="cmd">
        <label class="sr" for="cmd">Command</label>
        <input id="cmd" placeholder='e.g. "turn on the bedroom light" or "شغل التكييف"' autocomplete="off">
        <button class="btn" type="submit">Send</button>
        <button class="btn ghost" type="button" id="micBtn" aria-pressed="false" ${p.noVoiceInput ? 'disabled' : ''} aria-label="Speak a command">Mic</button>
        <select id="voiceLang" aria-label="Voice language"><option value="en-US">EN</option><option value="ar-EG">عربي</option></select>
      </form>
      <p id="cmdResult" class="muted" aria-live="polite"></p>
      <div class="quick ${p.noVoiceInput ? 'large' : ''}">
        ${[['All lights on', 'turn on all lights'], ['All lights off', 'turn off all lights'], ['Open curtains', 'open all curtains'], ['Unlock door', 'unlock the front door'], ['Help!', 'help']].map(([l, c]) => `<button class="btn ghost small ${c === 'help' ? 'danger' : ''}" data-cmd="${c}">${l}</button>`).join('')}
      </div>
    </section>
    <section class="card"><h2>Devices</h2><div id="devList"></div></section>`;
  renderDevices();
  $('#newRes').onclick = () => openResidentForm();
  if ($('#editRes')) $('#editRes').onclick = () => openResidentForm(customResident(S.profile));
  $('#cmdForm').onsubmit = (e) => { e.preventDefault(); const v = $('#cmd').value.trim(); if (v) runCommand(v); };
  $('#micBtn').onclick = startVoice;
  $$('[data-cmd]').forEach((b) => { b.onclick = () => runCommand(b.dataset.cmd, 'button'); });
}

// ----- custom residents (multiple disabilities) -----
function openResidentForm(existing) {
  S.editingResident = existing ? clone(existing) : { id: Date.now().toString(36), name: '', conds: [], isNew: true };
  S.tab = 'control'; renderTabs(); renderTop(); renderResidentForm();
}
function renderResidentForm() {
  const r = S.editingResident;
  const preview = composeProfile(r.name || 'This resident', r.conds);
  $('#panel').innerHTML = `<section class="card"><h2>${r.isNew ? 'Create a custom resident' : `Edit ${esc(r.name)}`}</h2>
    <p class="muted">Combine any disabilities. The house merges how it talks to them, and warns about hard combinations.</p>
    <form class="form" id="resForm">
      <label>Name<input name="name" value="${esc(r.name)}" placeholder="e.g. Grandpa Ahmed" required maxlength="40"></label>
      <fieldset><legend>Disabilities</legend>
        ${CONDITIONS.map((c) => `<label class="check"><input type="checkbox" name="cond" value="${c.id}" ${r.conds.includes(c.id) ? 'checked' : ''}> ${esc(c.label)}</label>`).join('')}
      </fieldset>
      <div class="preview"><b>How the home will adapt</b><ul>${preview.adapt.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
        <p class="muted">Announcements: ${preview.speak ? 'spoken by the speakers' : preview.blind ? 'vibration pad + caregiver phone' : 'text on screens + flashing lights'}.
        Voice commands: ${preview.noVoiceInput ? 'off (big buttons instead)' : 'on'}. ${preview.wheelchair ? 'Moves in a wheelchair.' : ''}</p></div>
      <p class="err" id="resErr"></p>
      <div class="row"><button class="btn" type="submit">${r.isNew ? 'Create resident' : 'Keep changes'}</button>
        <button class="btn ghost" type="button" id="resCancel">Cancel</button>
        ${r.isNew ? '' : '<button class="btn danger small" type="button" id="resDel">Delete resident</button>'}</div>
    </form></section>`;
  const f = $('#resForm');
  f.oninput = () => { r.name = f.name.value; r.conds = $$('input[name=cond]:checked', f).map((x) => x.value); const pos = f.name.selectionStart; renderResidentForm(); const n = $('#resForm input[name=name]'); n.focus(); n.setSelectionRange(pos, pos); };
  $('#resCancel').onclick = () => { S.editingResident = null; renderTop(); renderControl(); };
  if ($('#resDel')) $('#resDel').onclick = () => {
    if (!confirm(`Delete ${r.name}?`)) return;
    S.layout.residents = S.layout.residents.filter((x) => x.id !== r.id);
    if (S.profile === `custom:${r.id}`) { S.profile = 'elderly'; buildResident(); }
    S.editingResident = null; renderAll();
  };
  f.onsubmit = (e) => {
    e.preventDefault();
    if (!r.name.trim()) { $('#resErr').textContent = 'Give the resident a name.'; return; }
    if (!r.conds.length) { $('#resErr').textContent = 'Pick at least one disability.'; return; }
    const { isNew, ...clean } = r; clean.name = clean.name.trim();
    S.layout.residents ||= [];
    if (isNew) S.layout.residents.push(clean); else S.layout.residents = S.layout.residents.map((x) => (x.id === r.id ? clean : x));
    S.editingResident = null; S.profile = `custom:${clean.id}`;
    buildResident(); log(`Resident changed to: ${profile().label}`, 'info'); renderAll();
    toast(isNew ? `${clean.name} created. Click "Save for the team" so everyone can use this resident.` : 'Resident updated');
  };
}

function renderDevices() {
  const el = $('#devList'); if (!el) return;
  const devices = S.layout.items.filter((x) => TYPES[x.type]?.group === 'device' && !['speaker', 'strobe', 'vibe'].includes(x.type));
  const byRoom = {};
  devices.forEach((d) => { const r = roomAt(d.x, d.z)?.id || 'entrance'; (byRoom[r] ||= []).push(d); });
  el.innerHTML = ROOMS.filter((r) => byRoom[r.id]).map((r) => `<h3>${esc(r.name)}</h3>${byRoom[r.id].map((d) => {
    const st = S.dev[d.id] || {};
    const [on, label] = d.type === 'lock' ? [!st.locked, st.locked ? 'Locked' : 'Unlocked'] : d.type === 'curtain' ? [st.open, st.open ? 'Open' : 'Closed'] : [st.on, st.on ? 'On' : 'Off'];
    return `<div class="dev"><span>${esc(d.name)}</span><button class="switch" role="switch" aria-checked="${!!on}" data-toggle="${d.id}"><span>${label}</span></button></div>`;
  }).join('')}`).join('') || '<p class="muted">No devices. Add some in Edit house.</p>';
  $$('[data-toggle]', el).forEach((b) => { b.onclick = () => toggleDevice(b.dataset.toggle, 'tap in the app'); });
}
function toggleDevice(id, by) {
  const it = item(id); const st = S.dev[id] || {};
  if (it.type === 'lock') { setDevice(id, { locked: !st.locked }, by); S.doorOpen = !S.dev[id].locked; updateFrontDoor(); }
  else if (it.type === 'curtain') setDevice(id, { open: !st.open }, by);
  else if (TYPES[it.type].state && 'on' in TYPES[it.type].state) setDevice(id, { on: !st.on }, by);
}

function renderSelectedCard() {
  const it = item(S.selected); const card = $('#selCard');
  if (!it) { card.hidden = true; return; }
  const t = TYPES[it.type]; const st = S.dev[it.id] || {};
  const canToggle = ['light', 'ac', 'fan', 'tv', 'plug', 'lock', 'curtain'].includes(it.type);
  const canTest = t.group === 'sensor';
  card.hidden = false;
  card.innerHTML = `<button class="x" aria-label="Close" id="selClose">×</button>
    <b>${esc(it.name)}</b><p class="muted">${esc(t.label)} · ${esc(roomName(roomAt(it.x, it.z)?.id))}</p><p>${esc(t.help)}</p>
    ${canToggle ? `<button class="btn small" id="selToggle">${it.type === 'lock' ? (st.locked ? 'Unlock' : 'Lock') : it.type === 'curtain' ? (st.open ? 'Close' : 'Open') : (st.on ? 'Turn off' : 'Turn on')}</button>` : ''}
    ${canTest ? '<button class="btn small ghost" id="selTest">Trigger this sensor</button>' : ''}`;
  $('#selClose').onclick = () => select(null);
  if ($('#selToggle')) $('#selToggle').onclick = () => { toggleDevice(it.id, 'click on the map'); renderSelectedCard(); };
  if ($('#selTest')) $('#selTest').onclick = () => fireSensor(it, 'triggered manually (test)');
}

function renderScenarios() {
  $('#panel').innerHTML = `<section class="card"><h2>Emergency & daily-life scenarios</h2>
    <p class="muted">Run a scenario and watch which sensors react, which rules fire, and what reaches the caregiver's phone. Warnings in the log show gaps in the design.</p>
    <div class="scen">${SCENARIOS.map((s) => `<button class="scen-btn ${S.scenario === s.id ? 'active' : ''}" data-scen="${s.id}"><b>${esc(s.label)}</b><span>${esc(s.help)}</span></button>`).join('')}</div>
    <button class="btn ghost" id="resetScen">Reset scenario and clear alerts</button></section>
    <section class="card"><h2>What just happened</h2><ul class="log" id="miniLog"></ul></section>`;
  $$('[data-scen]').forEach((b) => { b.onclick = () => runScenario(b.dataset.scen); });
  $('#resetScen').onclick = () => resetScenario(false);
  renderMiniLog();
}
function renderMiniLog() {
  const el = $('#miniLog'); if (!el) return;
  el.innerHTML = S.log.slice(0, 12).map(logLi).join('') || '<li class="muted">Nothing yet.</li>';
}
const logLi = (l) => `<li data-kind="${l.kind}"><time>${fmt(l.t)}</time> ${esc(l.text)}</li>`;
function renderLog() {
  if (S.tab !== 'log') { renderMiniLog(); return; }
  $('#panel').innerHTML = `<section class="card"><h2>Event log</h2><p class="muted">Sensor events, rules, device changes and alerts, newest first. Orange lines are design gaps.</p>
    <ul class="log">${S.log.map(logLi).join('') || '<li class="muted">Nothing yet.</li>'}</ul></section>`;
}

// ----- rules UI -----
function describeWhen(w, night) {
  let s;
  if (w.type === 'sensor') s = `${item(w.target)?.name || '(removed sensor)'} fires`;
  else if (w.type === 'sensorType') s = `any ${TYPES[w.target]?.label.toLowerCase() || w.target} fires`;
  else s = `it is ${w.at}`;
  return `When ${s}${night ? ' at night' : ''}`;
}
function describeAction(a) {
  const A = ACTIONS[a.do]; if (!A) return a.do;
  if (A.text) return `${A.label}: “${a.text}”${a.urgent ? ' (urgent)' : ''}`;
  if (A.needs) return `${A.label} ${item(a.target)?.name || '(removed device)'}`;
  return A.label;
}
function renderRules() {
  if (S.editingRule) return renderRuleForm();
  const st = S.layout.settings;
  $('#panel').innerHTML = `<section class="card"><h2>Automation rules</h2><p class="muted">"When this happens, do that." Rules are shared with the team when you save.</p>
    <ul class="rules">${S.layout.rules.map((r) => `<li class="${r.enabled ? '' : 'off'}">
      <div><b>${esc(r.name)}</b><p>${esc(describeWhen(r.when, r.night))} → ${r.then.map((a) => esc(describeAction(a))).join(', ')}</p></div>
      <div class="row"><button class="switch small" role="switch" aria-checked="${r.enabled}" data-ren="${r.id}" aria-label="Rule on or off"><span>${r.enabled ? 'On' : 'Off'}</span></button>
      <button class="btn ghost small" data-redit="${r.id}">Edit</button></div></li>`).join('')}</ul>
    <button class="btn" id="addRule">Add rule</button></section>
    <section class="card"><h2>Monitoring settings</h2>
      <form class="form" id="setForm">
        <label>Alert if there's no movement after a fall for (minutes)<input type="number" min="5" max="240" name="inactivityMin" value="${st.inactivityMin}"></label>
        <label>Alert if the resident is still in bed at<input type="time" name="wakeBy" value="${st.wakeBy}"></label>
      </form></section>`;
  $$('[data-ren]').forEach((b) => { b.onclick = () => { const r = S.layout.rules.find((x) => x.id === b.dataset.ren); r.enabled = !r.enabled; renderRules(); updateSaveBar(); }; });
  $$('[data-redit]').forEach((b) => { b.onclick = () => { S.editingRule = clone(S.layout.rules.find((x) => x.id === b.dataset.redit)); renderRules(); }; });
  $('#addRule').onclick = () => { S.editingRule = { id: `r${Date.now().toString(36)}`, name: '', enabled: true, when: { type: 'sensorType', target: 'motion' }, night: false, then: [{ do: 'on', target: '' }], isNew: true }; renderRules(); };
  $('#setForm').oninput = (e) => {
    const f = e.currentTarget;
    S.layout.settings.inactivityMin = Math.max(5, Number(f.inactivityMin.value) || 30);
    if (f.wakeBy.value) S.layout.settings.wakeBy = f.wakeBy.value;
    updateSaveBar();
  };
}
function renderRuleForm() {
  const r = S.editingRule;
  const sensors = S.layout.items.filter((x) => TYPES[x.type]?.group === 'sensor');
  const sensorTypes = Object.entries(TYPES).filter(([, t]) => t.group === 'sensor');
  const opt = (v, l, sel) => `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(l)}</option>`;
  $('#panel').innerHTML = `<section class="card"><h2>${r.isNew ? 'New rule' : 'Edit rule'}</h2>
    <form class="form" id="ruleForm">
      <label>Name<input name="name" value="${esc(r.name)}" placeholder="e.g. Bathroom light at night" required></label>
      <fieldset><legend>When</legend>
        <select name="wtype">${opt('sensor', 'A specific sensor fires', r.when.type === 'sensor')}${opt('sensorType', 'Any sensor of a type fires', r.when.type === 'sensorType')}${opt('time', 'At a time of day', r.when.type === 'time')}</select>
        ${r.when.type === 'sensor' ? `<select name="wtarget">${sensors.map((s) => opt(s.id, s.name, s.id === r.when.target)).join('')}</select>` : ''}
        ${r.when.type === 'sensorType' ? `<select name="wtarget">${sensorTypes.map(([k, t]) => opt(k, t.label, k === r.when.target)).join('')}</select>` : ''}
        ${r.when.type === 'time' ? `<input type="time" name="wat" value="${esc(r.when.at || '08:00')}">` : ''}
        <label class="check"><input type="checkbox" name="night" ${r.night ? 'checked' : ''}> Only at night (22:00–06:00)</label>
      </fieldset>
      <fieldset><legend>Then</legend>
        ${r.then.map((a, i) => {
    const A = ACTIONS[a.do] || {};
    const targets = A.needs ? S.layout.items.filter((x) => A.needs.includes(x.type)) : [];
    return `<div class="act" data-i="${i}">
            <select data-f="do">${Object.entries(ACTIONS).map(([k, v]) => opt(k, v.label, k === a.do)).join('')}</select>
            ${A.needs ? `<select data-f="target">${targets.length ? targets.map((x) => opt(x.id, x.name, x.id === a.target)).join('') : '<option value="">No matching device</option>'}</select>` : ''}
            ${A.text ? `<input data-f="text" value="${esc(a.text || '')}" placeholder="Message">` : ''}
            ${a.do === 'notify' ? `<label class="check"><input type="checkbox" data-f="urgent" ${a.urgent ? 'checked' : ''}> Urgent</label>` : ''}
            <button type="button" class="btn ghost small" data-rm="${i}" aria-label="Remove this action">Remove</button></div>`;
  }).join('')}
        <button type="button" class="btn ghost small" id="addAct">Add action</button>
      </fieldset>
      <p class="err" id="ruleErr"></p>
      <div class="row"><button class="btn" type="submit">${r.isNew ? 'Add rule' : 'Keep changes'}</button><button class="btn ghost" type="button" id="cancelRule">Cancel</button>
      ${r.isNew ? '' : '<button class="btn danger small" type="button" id="delRule">Delete rule</button>'}</div>
    </form></section>`;
  const f = $('#ruleForm');
  const sync = () => {
    r.name = f.name.value;
    const wtype = f.wtype.value;
    if (wtype !== r.when.type) r.when = wtype === 'time' ? { type: 'time', at: '08:00' } : { type: wtype, target: wtype === 'sensor' ? sensors[0]?.id : 'motion' };
    else if (wtype === 'time') r.when.at = f.wat.value;
    else r.when.target = f.wtarget.value;
    r.night = f.night.checked;
    $$('.act', f).forEach((row) => {
      const a = r.then[Number(row.dataset.i)];
      const doSel = $('[data-f=do]', row).value;
      if (doSel !== a.do) { Object.keys(a).forEach((k) => delete a[k]); a.do = doSel; const A = ACTIONS[doSel]; if (A.needs) a.target = S.layout.items.find((x) => A.needs.includes(x.type))?.id || ''; if (A.text) a.text = ''; return; }
      if ($('[data-f=target]', row)) a.target = $('[data-f=target]', row).value;
      if ($('[data-f=text]', row)) a.text = $('[data-f=text]', row).value;
      if ($('[data-f=urgent]', row)) a.urgent = $('[data-f=urgent]', row).checked;
    });
  };
  f.onchange = (e) => { sync(); if (e.target.matches('select')) renderRuleForm(); };
  $('#addAct').onclick = () => { sync(); r.then.push({ do: 'notify', text: '', urgent: false }); renderRuleForm(); };
  $$('[data-rm]', f).forEach((b) => { b.onclick = () => { sync(); r.then.splice(Number(b.dataset.rm), 1); renderRuleForm(); }; });
  $('#cancelRule').onclick = () => { S.editingRule = null; renderRules(); };
  if ($('#delRule')) $('#delRule').onclick = () => { S.layout.rules = S.layout.rules.filter((x) => x.id !== r.id); S.editingRule = null; renderRules(); updateSaveBar(); };
  f.onsubmit = (e) => {
    e.preventDefault(); sync();
    if (!r.name.trim()) { $('#ruleErr').textContent = 'Give the rule a name.'; return; }
    if (!r.then.length) { $('#ruleErr').textContent = 'Add at least one action.'; return; }
    if (r.then.some((a) => ACTIONS[a.do].needs && !a.target)) { $('#ruleErr').textContent = 'One action has no device — add that device in Edit house first.'; return; }
    const { isNew, ...clean } = r;
    if (isNew) S.layout.rules.push(clean); else S.layout.rules = S.layout.rules.map((x) => (x.id === r.id ? clean : x));
    S.editingRule = null; renderRules(); updateSaveBar();
  };
}

// ----- edit house UI -----
function renderEditor() {
  if (S.tab !== 'edit') return;
  const it = S.selected && item(S.selected);
  const group = (g) => Object.entries(TYPES).filter(([, t]) => t.group === g)
    .map(([k, t]) => `<button class="pal ${S.placing === k ? 'active' : ''}" data-place="${k}" style="--c:${t.color}"><i></i>${esc(t.label)}</button>`).join('');
  $('#panel').innerHTML = `<section class="card"><h2>Edit the house</h2>
      <p class="muted">${S.placing ? `<b>Click on the floor to place: ${esc(TYPES[S.placing].label)}</b> (Esc to cancel)` : 'Pick something to add, then click on the floor. Drag any device or sensor to move it. Click one to edit it.'}</p>
      <h3>Sensors</h3><div class="palette">${group('sensor')}</div>
      <h3>Devices</h3><div class="palette">${group('device')}</div></section>
    ${it ? `<section class="card"><h2>${esc(it.name)}</h2>
      <form class="form" id="itemForm">
        <label>Name<input name="name" value="${esc(it.name)}"></label>
        <p class="muted">${esc(TYPES[it.type].label)} in the ${esc(roomName(roomAt(it.x, it.z)?.id).toLowerCase())} · x ${it.x.toFixed(1)} m, z ${it.z.toFixed(1)} m</p>
        ${'rot' in it || ['camera', 'ac'].includes(it.type) ? `<label>Facing direction (degrees)<input type="range" name="rot" min="0" max="355" step="5" value="${it.rot || 0}"><output>${it.rot || 0}°</output></label>` : ''}
        ${it.type === 'motion' ? `<label>Detection radius (m)<input type="range" name="radius" min="1" max="5" step="0.1" value="${it.radius ?? TYPES.motion.radius}"><output>${it.radius ?? TYPES.motion.radius} m</output></label>` : ''}
        ${it.type === 'camera' ? `<label>Field of view (degrees)<input type="range" name="fov" min="40" max="180" step="5" value="${it.fov ?? TYPES.camera.fov}"><output>${it.fov ?? TYPES.camera.fov}°</output></label>
          <label>Range (m)<input type="range" name="range" min="2" max="10" step="0.5" value="${it.range ?? TYPES.camera.range}"><output>${it.range ?? TYPES.camera.range} m</output></label>` : ''}
        <p class="muted">${esc(TYPES[it.type].help)}</p>
        ${usedBy(it.id).length ? `<p class="muted">Used by rules: ${usedBy(it.id).map((r) => esc(r.name)).join(', ')}</p>` : ''}
        <div class="row"><button class="btn danger small" type="button" id="delItem">Remove from the house</button><button class="btn ghost small" type="button" id="deselect">Done</button></div>
      </form></section>` : ''}
    <section class="card"><h2>Start over</h2><button class="btn ghost small" id="resetLayout">Reset the house to the default layout</button></section>`;
  $$('[data-place]').forEach((b) => { b.onclick = () => { S.placing = S.placing === b.dataset.place ? null : b.dataset.place; select(null); renderEditor(); }; });
  if (it) {
    const f = $('#itemForm');
    f.oninput = (e) => {
      const el = e.target;
      if (el.name === 'name') { it.name = el.value; meshes[it.id].parts.label.element.textContent = it.name; }
      else { it[el.name] = Number(el.value); el.nextElementSibling.textContent = `${el.value}${el.name === 'radius' || el.name === 'range' ? ' m' : '°'}`; rebuildItems(); }
      updateSaveBar();
    };
    $('#delItem').onclick = () => {
      const users = usedBy(it.id);
      if (users.length && !confirm(`"${it.name}" is used by ${users.length} rule(s). Remove it anyway? Those rule actions will stop working.`)) return;
      S.layout.items = S.layout.items.filter((x) => x.id !== it.id); S.selected = null; rebuildItems(); renderEditor(); updateSaveBar();
    };
    $('#deselect').onclick = () => select(null);
  }
  $('#resetLayout').onclick = () => {
    if (!confirm('Replace the house with the default layout? Your team\'s changes are lost after you save.')) return;
    S.layout = defaultLayout(); S.dev = {}; S.selected = null; rebuildItems(); renderEditor(); updateSaveBar();
  };
}
const usedBy = (id) => S.layout.rules.filter((r) => r.when.target === id || r.then.some((a) => a.target === id));

function updateSaveBar() {
  const bar = $('#saveBar'); const d = dirty();
  bar.hidden = !d;
  $('#editedBy').textContent = S.updatedBy ? `Last saved by ${S.updatedBy}` : 'Default layout (not saved yet)';
}

async function save() {
  const btn = $('#saveBtn'); btn.disabled = true; btn.textContent = 'Saving…';
  try {
    const r = await api('/api/sim', { method: 'PUT', json: { data: S.layout, base: S.base } });
    S.base = r.updated_at; S.savedJson = JSON.stringify(S.layout); S.updatedBy = S.me.name;
    toast('Saved. The team sees this house now.');
  } catch (e) {
    toast(e.message);
    if (e.status === 409 && confirm(`${e.message}\n\nLoad their version now? (Your unsaved changes will be lost.)`)) await loadLayout();
  }
  btn.disabled = false; btn.textContent = 'Save for the team';
  updateSaveBar();
}
function discard() { S.layout = JSON.parse(S.savedJson); S.selected = null; S.editingRule = null; rebuildItems(); renderAll(); }

function renderPhone() {
  const el = $('#phoneList');
  const open = S.alerts.filter((a) => !a.ack).length;
  $('#phoneCount').textContent = open ? `${open} new` : 'No new alerts';
  $('#phone').classList.toggle('alarm', S.alerts.some((a) => a.urgent && !a.ack));
  el.innerHTML = S.alerts.map((a) => `<li class="${a.urgent ? 'urgent' : ''} ${a.ack ? 'ack' : ''}"><time>${fmt(a.t)}</time>${esc(a.text)}
    ${a.ack ? '<em>Acknowledged</em>' : `<button class="btn small" data-ack="${a.id}">I'm on it</button>`}</li>`).join('') || '<li class="muted">Alerts from the house appear here.</li>';
  $$('[data-ack]', el).forEach((b) => { b.onclick = () => { const a = S.alerts.find((x) => String(x.id) === b.dataset.ack); a.ack = true; log('Caregiver acknowledged the alert', 'notify'); if (!profile().deaf) announce('Your caregiver is on the way.'); else if (!profile().blind) flashStrobes(); renderPhone(); }; });
}

function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; $('#toasts').append(t); setTimeout(() => t.remove(), 4500);
}

function setSpeed(s) { S.speed = s; S.paused = false; renderTop(); }

// ---------------- animation loop ----------------
let lastMinuteCheck = S.clock;
function animate(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000); lastFrame = now;
  if (!S.paused) {
    const prev = S.clock;
    S.clock += dt * S.speed;
    if (S.clock >= 1440) { S.clock -= 1440; lastMinuteCheck -= 1440; }
    if (Math.floor(S.clock) !== Math.floor(lastMinuteCheck)) { onMinute(lastMinuteCheck, S.clock); lastMinuteCheck = S.clock; renderClock(); if (S.tab === 'control' && !document.activeElement?.matches('input,select')) refreshResidentText(); }
    if (prev > S.clock) lastMinuteCheck = S.clock;
    stepResident(dt);
  }
  // day/night lighting
  const night = isNight(S.clock); const dusk = (S.clock > 18 * 60 && S.clock < 22 * 60) || (S.clock >= 6 * 60 && S.clock < 7 * 60);
  const k = night ? 0.25 : dusk ? 0.6 : 1;
  hemi.intensity += ((1.6 * k) - hemi.intensity) * 0.05; sun.intensity += ((1.8 * k) - sun.intensity) * 0.05;
  scene.background = new THREE.Color(night ? '#1c2b2a' : dusk ? '#9fb2ae' : '#dfe8e5');
  // effects
  const t = now / 1000;
  for (const [id, m] of Object.entries(meshes)) {
    const it = item(id); if (!it) continue;
    if (it.type === 'fan' && S.dev[id]?.on) m.parts.blades.rotation.y += dt * 8;
    if (it.type === 'strobe') { const on = now < strobeUntil && Math.floor(t * 6) % 2 === 0; m.parts.light.intensity = on ? 12 : 0; m.parts.box.material.emissive.set(on ? '#ff2a2a' : '#000'); }
    if (it.type === 'vibe') m.parts.box.position.x = now < vibeUntil ? Math.sin(t * 60) * 0.02 : 0;
    if (m.parts.dot && TYPES[it.type].group === 'sensor') { const f = m.flashUntil > now; m.parts.dot.scale.setScalar(f ? 1.8 + Math.sin(t * 12) * 0.4 : 1); m.parts.dot.material.emissiveIntensity = f ? 2.5 : 0.6; }
    if (m.flashUntil && m.flashUntil < now && m.parts.label.visible && !S.labels && S.selected !== id) m.parts.label.visible = false;
  }
  for (let i = pulses.length - 1; i >= 0; i--) {
    const p = pulses[i]; const ring = p.m.parts.ring;
    if (now > p.until) { if (ring) { ring.scale.setScalar(1); ring.material.emissive.set('#000'); } pulses.splice(i, 1); continue; }
    if (ring) { ring.scale.setScalar(1 + ((t * 2) % 1) * 1.5); ring.material.emissive.set('#5fd0e0'); }
  }
  for (const h of S.hazards) {
    if (h.kind === 'water') { const s = Math.min(1.4, 0.2 + (now - h.started) / 4000); h.g.userData.grow.scale.setScalar(s); }
    else h.g.children.forEach((p) => { if (!p.userData.v) { if (p.isLight) p.intensity = 3 + Math.sin(t * 20) * 1.5; return; } p.position.x += p.userData.v.x * dt; p.position.y += p.userData.v.y * dt; p.position.z += p.userData.v.z * dt; if (p.position.y > 2.6) { p.position.set(8.8 + (Math.random() - 0.5), 0.9, 0.8); } });
  }
  if (R.fallen) residentParts.alarm.material.opacity = 0.5 + Math.sin(t * 6) * 0.4;
  controls.update();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
  requestAnimationFrame(animate);
}
function refreshResidentText() { const big = $('#panel .big'); if (big) big.textContent = `${R.activity[0].toUpperCase()}${R.activity.slice(1)}${R.room ? ` · ${roomName(R.room)}` : ''}`; }

// ---------------- load / poll ----------------
async function loadLayout() {
  const r = await api('/api/sim');
  S.layout = r.data || defaultLayout();
  S.layout.settings ||= { inactivityMin: 30, wakeBy: '08:30' };
  S.layout.routine ||= defaultLayout().routine;
  S.layout.residents ||= [];
  S.base = r.updated_at; S.updatedBy = r.updated_by_name || null;
  S.savedJson = JSON.stringify(S.layout);
  rebuildItems(); renderAll();
}
async function pollVersion() {
  try {
    const v = await api('/api/sim/version');
    if (v.updated_at && S.base && new Date(v.updated_at).getTime() !== new Date(S.base).getTime()) {
      if (!dirty() && !drag) { await loadLayout(); toast(`${v.updated_by_name || 'A teammate'} updated the house`); }
      else $('#editedBy').textContent = `${v.updated_by_name || 'A teammate'} saved a newer version — save or discard to sync`;
    }
  } catch { /* offline */ }
}

// ---------------- boot ----------------
async function boot() {
  try { S.me = await api('/api/me'); } catch { return; }
  $('#who').textContent = S.me.name;
  buildStatic(); buildResident(); resize();
  await loadLayout();
  renderClock();
  log('Simulation started. The resident is asleep; the day begins at 07:00.', 'info');
  requestAnimationFrame(animate);
  setInterval(pollVersion, 20000);

  $$('[data-tab]').forEach((b) => { b.onclick = () => { S.tab = b.dataset.tab; S.placing = null; if (S.tab !== 'edit') $('#selCard').hidden = true; refreshItemVisibility(); renderAll(); }; });
  $$('[data-speed]').forEach((b) => { b.onclick = () => setSpeed(Number(b.dataset.speed)); });
  $('#pauseBtn').onclick = () => { S.paused = !S.paused; renderTop(); };
  $('#profile').onchange = (e) => {
    if (e.target.value === '__new') { openResidentForm(); return; }
    S.profile = e.target.value; buildResident(); log(`Resident changed to: ${profile().label}`, 'info'); renderAll();
  };
  $('#soundBtn').onclick = () => { S.sound = !S.sound; if (!S.sound) speechSynthesis?.cancel(); renderTop(); };
  $('#wallsBtn').onclick = () => { S.wallsLow = !S.wallsLow; buildStatic(); renderTop(); };
  $('#labelsBtn').onclick = () => { S.labels = !S.labels; refreshItemVisibility(); renderTop(); };
  $('#coverBtn').onclick = () => { S.coverage = !S.coverage; refreshItemVisibility(); renderTop(); };
  $('#saveBtn').onclick = save; $('#discardBtn').onclick = discard;
  $('#phoneToggle').onclick = () => $('#phone').classList.toggle('min');
  $('#topView').onclick = () => { camera.position.set(6, 17, 4.6); controls.target.set(6, 0, 4.5); };
  $('#resetView').onclick = () => { camera.position.set(6, 13.5, 15.5); controls.target.set(6, 0, 4.3); };
  window.addEventListener('beforeunload', (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });
  window.__sim = { S, R, runCommand, runScenario, fireSensor, item }; // handy for debugging in the console
}
boot();
