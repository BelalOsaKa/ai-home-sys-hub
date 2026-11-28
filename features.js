// Smart home features an item (paper, idea, note, task) can relate to.
// Used for filtering; auto-tagged by keywords and by the AI summary, editable by members.
const FEATURES = [
  { id: 'fall', label: 'Fall detection', re: /\bfalls?\b|fall[- ]detect|fall risk|pose estimat/i },
  { id: 'activity', label: 'Activity & routine monitoring', re: /activit(y|ies) recognition|\badl\b|daily (living|routine)|routine|anomal|behavio(u)?r(al)? monitor|casas|human activity/i },
  { id: 'voice', label: 'Voice control & assistants', re: /voice|speech recogn|spoken|speaker|alexa|google assistant|siri|natural language command|asr\b|whisper/i },
  { id: 'gesture', label: 'Gesture, eye & alternative control', re: /gesture|eye[- ]?(gaze|track|blink)|blink|head movement|brain[- ]computer|bci\b|switch access|sip[- ]and[- ]puff/i },
  { id: 'automation', label: 'Device control & automation', re: /automat|smart (light|plug|lock|device|appliance)|home control|service composition|actuator|rule[- ]based|personali[sz]ed (smart )?home|user preference/i },
  { id: 'alerts', label: 'Caregiver alerts & emergency', re: /caregiver|emergency|alert|alarm|notif|panic|sos\b|remote monitor/i },
  { id: 'vision', label: 'Vision assistance (navigation, objects)', re: /visual(ly)? impair|blind|low vision|object detect|obstacle|navigation|smart cane|scene descri|ocr\b/i },
  { id: 'hearing', label: 'Sound alerts & sign language', re: /deaf|hard of hearing|hearing impair|sign language|sound (alert|event|recogn)|environmental sound|vibrat/i },
  { id: 'health', label: 'Health monitoring (vitals, tremor, speech)', re: /health monitor|vital|heart rate|tremor|dysarthria|parkinson|medication|wearable|ecg|blood pressure|wi-?fi sens/i },
  { id: 'safety', label: 'Fire, gas & home safety', re: /\bfire\b|smoke|gas leak|\bgas\b|water leak|flood|intru|security camera|home safety/i },
  { id: 'energy', label: 'Energy management', re: /energy|power consumption|hvac|thermal comfort|electricity/i },
  { id: 'robots', label: 'Robots & AI agents (LLMs)', re: /robot|\bllm|large language model|multimodal (large )?language|agent/i },
  { id: 'privacy', label: 'Privacy & security', re: /privacy|security|ethic|encrypt|gdpr|data protection/i },
  { id: 'hardware', label: 'Hardware, IoT & edge devices', re: /raspberry|arduino|esp32|iot\b|internet of things|edge (device|comput)|sensor network|zigbee|mqtt|microcontroller/i },
  { id: 'simulation', label: 'Simulation & datasets', re: /simulat|dataset|digital twin|synthetic data|benchmark/i },
];
const FEATURE_IDS = FEATURES.map((f) => f.id);

// Keyword guess from an item's text (used when nobody picked features)
function guessFeatures(...texts) {
  const t = texts.filter(Boolean).join(' \n ');
  return FEATURES.filter((f) => f.re.test(t)).map((f) => f.id);
}

module.exports = { FEATURES, FEATURE_IDS, guessFeatures, publicFeatures: FEATURES.map(({ id, label }) => ({ id, label })) };
