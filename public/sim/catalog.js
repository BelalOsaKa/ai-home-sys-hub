// What can be placed in the house, the disability profiles, and the default layout + rules.

// group: device (can be controlled) | sensor (detects things)
export const TYPES = {
  light: { group: 'device', label: 'Light', color: '#f2c230', y: 2.35, state: { on: false }, help: 'Ceiling light. Turn on/off by click, command or rule.' },
  lock: { group: 'device', label: 'Smart door lock', color: '#c4472f', y: 1.05, state: { locked: true }, help: 'Front door lock. Unlocks automatically in emergencies so helpers can get in.' },
  ac: { group: 'device', label: 'Air conditioner', color: '#5aa9e6', y: 2.1, state: { on: false }, help: 'Wall AC unit.' },
  fan: { group: 'device', label: 'Ceiling fan', color: '#8fb8b2', y: 2.4, state: { on: false }, help: 'Spins when on.' },
  curtain: { group: 'device', label: 'Motorized curtains', color: '#b06a8f', y: 0.6, state: { open: false }, help: 'Open/close by voice — useful for wheelchair users.' },
  tv: { group: 'device', label: 'TV', color: '#3b4a57', y: 1.1, state: { on: false }, help: 'Smart TV.' },
  plug: { group: 'device', label: 'Smart plug', color: '#6c7a89', y: 0.35, state: { on: true }, help: 'Cuts power to an appliance (e.g. the stove on a gas leak).' },
  speaker: { group: 'device', label: 'Smart speaker', color: '#16302e', y: 0.95, state: {}, help: 'Speaks announcements and answers voice commands (key for blind users).' },
  strobe: { group: 'device', label: 'Flashing alert light', color: '#ff4d4d', y: 2.3, state: {}, help: 'Flashes on alarms and the doorbell (key for deaf users).' },
  vibe: { group: 'device', label: 'Vibration pad', color: '#9b59b6', y: 0.55, state: {}, help: 'Under the pillow/chair; vibrates on alarms so a deaf user wakes up.' },

  motion: { group: 'sensor', label: 'Motion sensor', color: '#0e7c74', y: 2.3, radius: 2.6, help: 'Detects movement within its radius in the same room.' },
  door: { group: 'sensor', label: 'Door sensor', color: '#0e7c74', y: 2.0, help: 'Fires when someone passes through the doorway it is placed on.' },
  camera: { group: 'sensor', label: 'Fall-detection camera', color: '#2b5f9e', y: 2.3, fov: 100, range: 6.5, help: 'AI camera (pose / CNN-LSTM). Detects a fall if the resident is inside its view.' },
  smoke: { group: 'sensor', label: 'Smoke / fire detector', color: '#e67e22', y: 2.45, help: 'Detects smoke in its room.' },
  gas: { group: 'sensor', label: 'Gas detector', color: '#d35400', y: 0.4, help: 'Detects gas leaks in its room.' },
  water: { group: 'sensor', label: 'Water leak sensor', color: '#3498db', y: 0.05, help: 'On the floor; detects water leaks in its room.' },
  bed: { group: 'sensor', label: 'Bed occupancy sensor', color: '#8e44ad', y: 0.56, help: 'Under the mattress. Fires when the resident gets out of bed.' },
  panic: { group: 'sensor', label: 'Panic button', color: '#c0392b', y: 0.9, help: 'Wearable or wall button. Pressing it calls for help.' },
  doorbell: { group: 'sensor', label: 'Doorbell', color: '#16a085', y: 1.3, help: 'Rings when a visitor arrives.' },
};

export const PROFILES = {
  none: { label: 'No specific disability', short: 'General', adapt: ['Standard alerts to the caregiver\'s phone.'], speak: false, flash: false, speed: 1.6 },
  mobility: {
    label: 'Wheelchair user (mobility)', short: 'Wheelchair', speed: 1.1, speak: true, flash: false, wheelchair: true,
    adapt: ['Voice control for lights, curtains, AC and the door — no need to reach switches.', 'Front door unlocks by voice for visitors and helpers.', 'Fall/emergency alerts go straight to the caregiver.'],
  },
  visual: {
    label: 'Blind / low vision (visual)', short: 'Blind', speed: 1.2, speak: true, flash: false, blind: true,
    adapt: ['The home speaks every important event out loud.', 'Voice commands control everything; it answers by voice.', 'Doorbell and alarms are announced with the room name.'],
  },
  hearing: {
    label: 'Deaf / hard of hearing (hearing)', short: 'Deaf', speed: 1.6, speak: false, flash: true, deaf: true,
    adapt: ['Alarms and the doorbell flash lights instead of sounding.', 'Vibration pad wakes the resident at night.', 'Announcements appear as text on screens and the phone.'],
  },
  speech: {
    label: 'Speech impairment', short: 'Speech', speed: 1.6, speak: true, flash: false, noVoiceInput: true,
    adapt: ['Big tap buttons and gestures instead of voice commands.', 'Panic button and caregiver chat for help.'],
  },
  elderly: {
    label: 'Elderly / cognitive decline', short: 'Elderly', speed: 0.9, speak: true, flash: false, elderly: true,
    adapt: ['Fall detection by camera plus "no movement" monitoring.', 'Routine monitoring: alerts if not up by the usual time.', 'Spoken medication and meal reminders.', 'Night path lights when getting out of bed.'],
  },
};

// Disabilities that can be combined in a custom resident
export const CONDITIONS = [
  { id: 'mobility', label: 'Uses a wheelchair (mobility)' },
  { id: 'visual', label: 'Blind / low vision' },
  { id: 'hearing', label: 'Deaf / hard of hearing' },
  { id: 'speech', label: 'Speech impairment' },
  { id: 'elderly', label: 'Elderly / cognitive decline' },
];

// Merge several disabilities into one profile: how the house must talk to this person
export function composeProfile(name, conds) {
  const parts = conds.map((c) => PROFILES[c]).filter(Boolean);
  if (!parts.length) return { ...PROFILES.none, label: `${name} (no specific disability)`, short: name };
  const has = (c) => conds.includes(c);
  const deaf = has('hearing'); const blind = has('visual');
  // drop tips that don't work for this combination (e.g. spoken alerts for someone who is also deaf)
  const conflicts = [
    deaf && /speaks|by voice|spoken|announced/i,
    blind && /flash|screens|text on/i,
    has('speech') && /^Voice control for|Voice commands control|unlocks by voice|answers by voice/i,
  ].filter(Boolean);
  const adapt = [...new Set(parts.flatMap((p) => p.adapt))].filter((a) => !conflicts.some((re) => re.test(a)));
  const extra = [];
  if (deaf && blind) extra.push('Deafblind: the house can\'t rely on sound or screens — alerts go to the vibration pad and straight to the caregiver. Consider a tactile wristband or braille display.');
  if (blind && has('speech')) extra.push('Can\'t use voice commands or screens: large tactile buttons and the panic button are the main controls.');
  if (deaf && has('speech')) extra.push('Communicates by text and gestures: the caregiver chat and big buttons replace voice.');
  if (has('mobility') && has('elderly')) extra.push('Higher fall risk: a fall-detection camera in every room is recommended.');
  if (has('mobility') && has('speech')) extra.push('Can\'t reach switches or use voice: a tablet with big buttons mounted on the wheelchair (or eye-gaze control) runs the house.');
  if (has('mobility') && blind) extra.push('Voice-controlled doors and lights, with spoken confirmations of every action.');
  return {
    label: `${name} (${parts.map((p) => p.short).join(' + ')})`, short: name, custom: true, conds,
    speed: Math.min(...parts.map((p) => p.speed)), wheelchair: has('mobility'), blind, deaf, elderly: has('elderly'),
    speak: !deaf, flash: deaf && !blind, noVoiceInput: has('speech'), adapt: [...extra, ...adapt],
  };
}

export const NIGHT = { from: 22 * 60, to: 6 * 60 };
export const isNight = (min) => min >= NIGHT.from || min < NIGHT.to;

export const DEFAULT_ROUTINE = [
  { at: '07:00', spot: 'bedside' }, { at: '07:10', spot: 'toilet' }, { at: '07:25', spot: 'sink' },
  { at: '07:40', spot: 'stove' }, { at: '08:00', spot: 'table' }, { at: '08:40', spot: 'sofa' },
  { at: '10:00', spot: 'desk' }, { at: '12:30', spot: 'stove' }, { at: '13:00', spot: 'table' },
  { at: '13:45', spot: 'bed' }, { at: '15:00', spot: 'sofa' }, { at: '17:30', spot: 'desk' },
  { at: '19:30', spot: 'stove' }, { at: '20:00', spot: 'table' }, { at: '20:40', spot: 'sofa' },
  { at: '22:30', spot: 'toilet' }, { at: '22:45', spot: 'bed' },
];

let n = 0;
const it = (type, name, x, z, extra = {}) => ({ id: `${type}-${++n}`, type, name, x, z, ...extra });

export function defaultLayout() {
  n = 0;
  const items = [
    // lights
    it('light', 'Living room light', 3, 2.5), it('light', 'Kitchen light', 8, 2), it('light', 'Entrance light', 11, 2),
    it('light', 'Hallway light', 9, 4.75), it('light', 'Bedroom light', 3, 7), it('light', 'Bathroom light', 7.5, 7.2),
    it('light', 'Study light', 10.5, 7.2),
    // other devices
    it('lock', 'Front door lock', 11.85, 2.3), it('ac', 'Living room AC', 5.85, 2.6, { rot: 180 }), it('ac', 'Bedroom AC', 0.15, 7, { rot: 0 }),
    it('fan', 'Bedroom fan', 3.6, 6.4), it('curtain', 'Living room curtains', 2.9, 0.12), it('curtain', 'Bedroom curtains', 2.9, 8.88),
    it('tv', 'Living room TV', 2.5, 4.65), it('plug', 'Stove plug', 8.8, 0.3), it('speaker', 'Living room speaker', 4.6, 4.6),
    it('speaker', 'Bedroom speaker', 3.65, 8.45), it('strobe', 'Hallway flash light', 10, 4.75), it('strobe', 'Bedroom flash light', 1, 5.4),
    it('vibe', 'Pillow vibration pad', 1.6, 8.3),
    // sensors
    it('motion', 'Living room motion', 0.4, 4.6), it('motion', 'Kitchen motion', 9.7, 0.3), it('motion', 'Hallway motion', 6.4, 4.75),
    it('motion', 'Bedroom motion', 5.6, 5.4), it('motion', 'Bathroom motion', 8.8, 5.8), it('motion', 'Study motion', 11.7, 5.8),
    it('door', 'Front door sensor', 11.9, 1.9), it('door', 'Bathroom door sensor', 7.5, 5.5),
    it('camera', 'Living room camera', 5.8, 4.8, { rot: 225 }), it('camera', 'Bedroom camera', 5.8, 5.2, { rot: 135 }),
    it('camera', 'Bathroom camera', 6.2, 5.7, { rot: 45 }),
    it('smoke', 'Kitchen smoke detector', 8, 2.2), it('smoke', 'Living room smoke detector', 3, 3.2),
    it('gas', 'Kitchen gas detector', 9.6, 1.0), it('water', 'Bathroom leak sensor', 6.6, 6.2),
    it('bed', 'Bed sensor', 2.1, 7.4), it('panic', 'Panic button (wearable)', 3.7, 8.4), it('doorbell', 'Doorbell', 12.2, 2.9),
  ];
  const byName = (name) => items.find((x) => x.name === name).id;
  const rules = [
    { id: 'r1', name: 'Night path lights', enabled: true, when: { type: 'sensor', target: byName('Bed sensor') }, night: true,
      then: [{ do: 'on', target: byName('Bedroom light') }, { do: 'on', target: byName('Hallway light') }, { do: 'on', target: byName('Bathroom light') }] },
    { id: 'r2', name: 'Fall detected', enabled: true, when: { type: 'sensorType', target: 'camera' },
      then: [{ do: 'notify', text: 'Fall detected by camera — resident may need help', urgent: true }, { do: 'unlock', target: byName('Front door lock') }, { do: 'announce', text: 'A fall was detected. Help is on the way.' }] },
    { id: 'r3', name: 'Fire in the kitchen', enabled: true, when: { type: 'sensorType', target: 'smoke' },
      then: [{ do: 'notify', text: 'Smoke detected — possible fire', urgent: true }, { do: 'allLights' }, { do: 'unlock', target: byName('Front door lock') }, { do: 'announce', text: 'Fire alarm. Please leave through the front door. The door is unlocked.' }] },
    { id: 'r4', name: 'Gas leak', enabled: true, when: { type: 'sensorType', target: 'gas' },
      then: [{ do: 'off', target: byName('Stove plug') }, { do: 'notify', text: 'Gas leak detected in the kitchen — stove power cut', urgent: true }, { do: 'announce', text: 'Gas leak detected. The stove has been turned off.' }] },
    { id: 'r5', name: 'Water leak', enabled: true, when: { type: 'sensorType', target: 'water' },
      then: [{ do: 'notify', text: 'Water leak detected in the bathroom', urgent: false }, { do: 'announce', text: 'Water leak detected in the bathroom.' }] },
    { id: 'r6', name: 'Panic button', enabled: true, when: { type: 'sensorType', target: 'panic' },
      then: [{ do: 'notify', text: 'Panic button pressed — resident is asking for help', urgent: true }, { do: 'unlock', target: byName('Front door lock') }, { do: 'announce', text: 'Calling your caregiver now.' }] },
    { id: 'r7', name: 'Doorbell', enabled: true, when: { type: 'sensorType', target: 'doorbell' },
      then: [{ do: 'announce', text: 'Someone is at the front door.' }, { do: 'notify', text: 'Visitor at the front door', urgent: false }] },
    { id: 'r8', name: 'Welcome light', enabled: true, when: { type: 'sensor', target: byName('Front door sensor') }, night: true,
      then: [{ do: 'on', target: byName('Entrance light') }] },
    { id: 'r9', name: 'Good morning', enabled: true, when: { type: 'time', at: '07:00' },
      then: [{ do: 'open', target: byName('Bedroom curtains') }, { do: 'announce', text: 'Good morning. It is seven o\'clock.' }] },
    { id: 'r10', name: 'Medication reminder', enabled: true, when: { type: 'time', at: '09:00' },
      then: [{ do: 'announce', text: 'Time for your morning medication.' }, { do: 'notify', text: 'Reminder sent: morning medication', urgent: false }] },
    { id: 'r11', name: 'Lights off at bedtime', enabled: true, when: { type: 'time', at: '23:00' },
      then: [{ do: 'allLightsOff' }] },
  ];
  return {
    version: 1,
    items,
    rules,
    settings: { inactivityMin: 30, wakeBy: '08:30' },
    routine: DEFAULT_ROUTINE,
  };
}

export const ACTIONS = {
  on: { label: 'Turn on', needs: ['light', 'ac', 'fan', 'tv', 'plug'] },
  off: { label: 'Turn off', needs: ['light', 'ac', 'fan', 'tv', 'plug'] },
  open: { label: 'Open', needs: ['curtain'] },
  close: { label: 'Close', needs: ['curtain'] },
  unlock: { label: 'Unlock', needs: ['lock'] },
  lock: { label: 'Lock', needs: ['lock'] },
  allLights: { label: 'Turn on all lights' },
  allLightsOff: { label: 'Turn off all lights' },
  notify: { label: 'Notify caregiver', text: true },
  announce: { label: 'Announce (speaker / screen)', text: true },
  flash: { label: 'Flash alert lights' },
  vibrate: { label: 'Vibrate pad' },
};

export const SCENARIOS = [
  { id: 'fall', label: 'Resident falls', help: 'Falls where he is now. Cameras covering that spot should detect it; otherwise the "no movement" monitor should.' },
  { id: 'fire', label: 'Fire in the kitchen', help: 'Smoke fills the kitchen. Tests smoke detectors and the evacuation rule.' },
  { id: 'gas', label: 'Gas leak', help: 'Gas leaks near the stove. Tests the gas detector and cutting stove power.' },
  { id: 'water', label: 'Water leak in the bathroom', help: 'Floor floods. Tests leak sensors.' },
  { id: 'panic', label: 'Panic button pressed', help: 'Resident presses the wearable button.' },
  { id: 'missed', label: 'Doesn\'t get up (missed routine)', help: 'Stays in bed in the morning. Tests routine monitoring.' },
  { id: 'night', label: 'Night bathroom trip', help: 'Gets up at 02:30. Tests the bed sensor and night path lights.' },
  { id: 'doorbell', label: 'Visitor at the door', help: 'Doorbell rings. See how each profile is told.' },
];
