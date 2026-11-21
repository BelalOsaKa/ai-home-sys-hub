// The apartment: rooms, walls (with door gaps), windows, furniture, activity spots, and path finding.
// Units are metres. x runs west→east (0..12), z runs south→north (0..9).

export const ROOMS = [
  { id: 'living', name: 'Living room', x1: 0, z1: 0, x2: 6, z2: 5, color: '#e9e2d4' },
  { id: 'kitchen', name: 'Kitchen', x1: 6, z1: 0, x2: 10, z2: 4, color: '#dfe7e4' },
  { id: 'entrance', name: 'Entrance', x1: 10, z1: 0, x2: 12, z2: 4, color: '#e4e0ea' },
  { id: 'hall', name: 'Hallway', x1: 6, z1: 4, x2: 12, z2: 5.5, color: '#e8e6df' },
  { id: 'bedroom', name: 'Bedroom', x1: 0, z1: 5, x2: 6, z2: 9, color: '#e6dfe3' },
  { id: 'bathroom', name: 'Bathroom', x1: 6, z1: 5.5, x2: 9, z2: 9, color: '#d9e6ee' },
  { id: 'study', name: 'Study', x1: 9, z1: 5.5, x2: 12, z2: 9, color: '#e3e8dc' },
];
export const roomById = Object.fromEntries(ROOMS.map((r) => [r.id, r]));

// Wall segments [x1, z1, x2, z2]; gaps are doorways.
export const WALLS = [
  // outer
  [0, 0, 12, 0], [0, 0, 0, 9], [0, 9, 12, 9], [12, 0, 12, 1.5], [12, 2.5, 12, 9],
  // living | kitchen (arch 1..3)
  [6, 0, 6, 1], [6, 3, 6, 4],
  // kitchen | entrance
  [10, 0, 10, 4],
  // kitchen | hallway (door 7.5..8.5)
  [6, 4, 7.5, 4], [8.5, 4, 10, 4],
  // living | bedroom (door 4.4..5.4)
  [0, 5, 4.4, 5], [5.4, 5, 6, 5],
  // bedroom | bathroom+hall
  [6, 5, 6, 9],
  // hallway | bathroom (door 7..8), hallway | study (door 10..11)
  [6, 5.5, 7, 5.5], [8, 5.5, 9, 5.5], [9, 5.5, 10, 5.5], [11, 5.5, 12, 5.5],
  // bathroom | study
  [9, 5.5, 9, 9],
];

// Doorways between rooms (midpoints) — used for walking paths and door sensors
export const DOORS = [
  { id: 'd-living-kitchen', a: 'living', b: 'kitchen', x: 6, z: 2 },
  { id: 'd-living-hall', a: 'living', b: 'hall', x: 6, z: 4.5 },
  { id: 'd-kitchen-hall', a: 'kitchen', b: 'hall', x: 8, z: 4 },
  { id: 'd-entrance-hall', a: 'entrance', b: 'hall', x: 11, z: 4 },
  { id: 'd-living-bedroom', a: 'living', b: 'bedroom', x: 4.9, z: 5 },
  { id: 'd-hall-bathroom', a: 'hall', b: 'bathroom', x: 7.5, z: 5.5 },
  { id: 'd-hall-study', a: 'hall', b: 'study', x: 10.5, z: 5.5 },
];
export const FRONT_DOOR = { x: 12, z: 2 };

export const WINDOWS = [
  { id: 'w-living', x1: 1.6, z1: 0, x2: 4.2, z2: 0 },
  { id: 'w-bedroom', x1: 1.6, z1: 9, x2: 4.2, z2: 9 },
  { id: 'w-kitchen', x1: 7, z1: 0, x2: 9, z2: 0 },
  { id: 'w-study', x1: 12, z1: 6.5, x2: 12, z2: 8.2 },
];

// Furniture boxes: [label, x1, z1, x2, z2, height, color]
export const FURNITURE = [
  ['Sofa', 0.6, 0.3, 4.2, 1.2, 0.8, '#7d8f8a'],
  ['Coffee table', 1.6, 1.8, 3.2, 2.6, 0.45, '#a68a64'],
  ['TV unit', 1.4, 4.45, 3.6, 4.85, 0.6, '#5b4a3a'],
  ['Armchair', 4.6, 0.4, 5.6, 1.4, 0.8, '#7d8f8a'],
  ['Counter', 6.2, 0.15, 9.8, 0.8, 0.9, '#b9b2a6'],
  ['Stove', 8.4, 0.15, 9.2, 0.8, 0.92, '#4a4f55'],
  ['Fridge', 9.2, 3.1, 9.85, 3.85, 1.9, '#d8dcdf'],
  ['Kitchen table', 7, 2.1, 8.4, 3.1, 0.75, '#a68a64'],
  ['Bed', 0.9, 6.3, 3.3, 8.8, 0.5, '#b8aec0'],
  ['Nightstand', 3.4, 8.2, 3.9, 8.75, 0.55, '#5b4a3a'],
  ['Wardrobe', 4.6, 8.3, 5.9, 8.9, 2.0, '#8a7560'],
  ['Shower', 6.1, 7.6, 7.4, 8.9, 0.1, '#bcd3de'],
  ['Toilet', 8.15, 8.2, 8.75, 8.9, 0.45, '#f4f6f7'],
  ['Sink', 8.25, 6.3, 8.9, 6.9, 0.85, '#f4f6f7'],
  ['Desk', 10, 8.2, 11.8, 8.85, 0.75, '#a68a64'],
  ['Shoe rack', 10.15, 0.2, 11.2, 0.6, 0.5, '#5b4a3a'],
  ['Shelf', 9.1, 5.7, 9.5, 7.2, 1.6, '#8a7560'],
];

// Where the resident stands/sits for each activity
export const SPOTS = {
  bed: { room: 'bedroom', x: 2.1, z: 7.6, pose: 'lying', label: 'sleeping' },
  bedside: { room: 'bedroom', x: 3.8, z: 7.2, pose: 'standing', label: 'getting ready' },
  sofa: { room: 'living', x: 2.4, z: 1.35, pose: 'sitting', label: 'watching TV' },
  living: { room: 'living', x: 3.5, z: 3.2, pose: 'standing', label: 'in the living room' },
  stove: { room: 'kitchen', x: 8.8, z: 1.3, pose: 'standing', label: 'cooking' },
  table: { room: 'kitchen', x: 7.7, z: 3.5, pose: 'sitting', label: 'eating' },
  toilet: { room: 'bathroom', x: 8.4, z: 7.7, pose: 'standing', label: 'in the bathroom' },
  sink: { room: 'bathroom', x: 7.9, z: 6.6, pose: 'standing', label: 'washing up' },
  desk: { room: 'study', x: 10.9, z: 7.7, pose: 'sitting', label: 'at the desk' },
  entrance: { room: 'entrance', x: 11, z: 2, pose: 'standing', label: 'at the front door' },
  hall: { room: 'hall', x: 9, z: 4.75, pose: 'standing', label: 'in the hallway' },
};

export function roomAt(x, z) {
  // hallway overlaps nothing; check exact containment with a small margin
  return ROOMS.find((r) => x > r.x1 - 0.01 && x < r.x2 + 0.01 && z > r.z1 - 0.01 && z < r.z2 + 0.01 &&
    !(r.id === 'living' && x > 5.99 && z > 4) && !(r.id === 'bedroom' && z < 5.01 && x > 5.99)) || null;
}
export const roomCenter = (r) => ({ x: (r.x1 + r.x2) / 2, z: (r.z1 + r.z2) / 2 });

// Room graph via doors -> list of door waypoints from room A to room B
function roomPath(a, b) {
  if (a === b) return [];
  const prev = { [a]: null };
  const queue = [a];
  while (queue.length) {
    const r = queue.shift();
    for (const d of DOORS) {
      const next = d.a === r ? d.b : d.b === r ? d.a : null;
      if (next && !(next in prev)) { prev[next] = { from: r, door: d }; queue.push(next); }
    }
  }
  if (!(b in prev)) return null;
  const doors = [];
  for (let r = b; prev[r]; r = prev[r].from) doors.unshift(prev[r].door);
  return doors;
}

// Waypoints from a point to a point, passing through doorways (rooms are convex rectangles)
export function pathBetween(from, to) {
  const ra = roomAt(from.x, from.z);
  const rb = roomAt(to.x, to.z);
  if (!ra || !rb) return [to];
  const doors = roomPath(ra.id, rb.id) || [];
  const pts = [];
  for (const d of doors) {
    // step through the doorway perpendicular to the wall so the path doesn't clip corners
    const vertical = WALLS.some(([x1, , x2]) => x1 === x2 && Math.abs(x1 - d.x) < 0.01);
    const off = 0.45;
    const inA = vertical ? { x: d.x + (from.x < d.x ? -off : off), z: d.z } : { x: d.x, z: d.z + (from.z < d.z ? -off : off) };
    const inB = vertical ? { x: d.x + (from.x < d.x ? off : -off), z: d.z } : { x: d.x, z: d.z + (from.z < d.z ? off : -off) };
    pts.push(inA, inB);
    from = inB;
  }
  pts.push(to);
  return pts;
}

// ---------- 3D building ----------
export function buildHouse(THREE, wallHeight) {
  const group = new THREE.Group();
  const floors = [];

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: '#cfd8d5', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(6, -0.02, 4.5); ground.receiveShadow = true;
  ground.userData.kind = 'ground';
  group.add(ground);

  for (const r of ROOMS) {
    const w = r.x2 - r.x1; const d = r.z2 - r.z1;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color: r.color, roughness: 0.9 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(r.x1 + w / 2, 0.001 + (r.id === 'hall' ? 0.002 : 0), r.z1 + d / 2);
    m.receiveShadow = true;
    m.userData = { kind: 'floor', room: r.id };
    group.add(m); floors.push(m);
  }

  const walls = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: '#f7f5f0', roughness: 0.85 });
  const capMat = new THREE.MeshStandardMaterial({ color: '#16302e', roughness: 0.6 });
  const T = 0.12;
  for (const [x1, z1, x2, z2] of WALLS) {
    const len = Math.hypot(x2 - x1, z2 - z1) + T;
    const geo = new THREE.BoxGeometry(x1 === x2 ? T : len, wallHeight, x1 === x2 ? len : T);
    const m = new THREE.Mesh(geo, wallMat);
    m.position.set((x1 + x2) / 2, wallHeight / 2, (z1 + z2) / 2);
    m.castShadow = true; m.receiveShadow = true;
    m.userData.kind = 'wall';
    walls.add(m);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(x1 === x2 ? T + 0.01 : len, 0.03, x1 === x2 ? len : T + 0.01), capMat);
    cap.position.set((x1 + x2) / 2, wallHeight + 0.015, (z1 + z2) / 2);
    walls.add(cap);
  }
  // windows (glass strips on outer walls)
  const glass = new THREE.MeshStandardMaterial({ color: '#9fd0e6', transparent: true, opacity: 0.55, roughness: 0.1 });
  for (const w of WINDOWS) {
    const len = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w.x1 === w.x2 ? 0.14 : len, Math.min(0.5, wallHeight * 0.45), w.x1 === w.x2 ? len : 0.14), glass);
    m.position.set((w.x1 + w.x2) / 2, wallHeight * 0.62, (w.z1 + w.z2) / 2);
    walls.add(m);
  }
  group.add(walls);

  // front door slab (hinged, opens when unlocked & opened by the lock device)
  const doorPivot = new THREE.Group();
  doorPivot.position.set(12, 0, 1.5);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.08, Math.min(2.1, wallHeight + 0.4), 1), new THREE.MeshStandardMaterial({ color: '#8a5a3c', roughness: 0.7 }));
  door.position.set(0, Math.min(2.1, wallHeight + 0.4) / 2, 0.5);
  door.castShadow = true;
  doorPivot.add(door);
  group.add(doorPivot);

  // furniture
  const furn = new THREE.Group();
  for (const [label, x1, z1, x2, z2, h, color] of FURNITURE) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1, h, z2 - z1), new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
    m.position.set((x1 + x2) / 2, h / 2, (z1 + z2) / 2);
    m.castShadow = true; m.receiveShadow = true;
    m.userData = { kind: 'furniture', label };
    furn.add(m);
  }
  // pillow + blanket accents
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.45), new THREE.MeshStandardMaterial({ color: '#f4f1ec' }));
  pillow.position.set(2.1, 0.56, 8.45); furn.add(pillow);
  group.add(furn);

  return { group, floors, doorPivot };
}
