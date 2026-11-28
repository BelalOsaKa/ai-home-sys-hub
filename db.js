// Database connection + schema (tables are created automatically on startup)
const { Pool } = require('pg');

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

const isLocal = /localhost|127\.0\.0\.1/.test(url);
// SSL is configured below, so drop sslmode/channel_binding from the URL (avoids driver warnings)
const cleanUrl = url.replace(/([?&])(sslmode|channel_binding)=[^&]*/g, '$1').replace(/[?&]+$/, '').replace('?&', '?');
const pool = new Pool({
  connectionString: cleanUrl,
  ssl: isLocal ? false : { rejectUnauthorized: false },
  max: Number(process.env.PG_POOL_MAX || 5),
});

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  api_key TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT '#6366f1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS items (
  id SERIAL PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('paper','idea','note','task')),
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  url TEXT,
  tags TEXT[] NOT NULL DEFAULT '{}',
  disabilities TEXT[] NOT NULL DEFAULT '{}',
  status TEXT,
  assignee_id INT REFERENCES users(id) ON DELETE SET NULL,
  due_date DATE,
  author_id INT REFERENCES users(id) ON DELETE SET NULL,
  ai_summary TEXT,
  ai_status TEXT NOT NULL DEFAULT 'none',
  file_name TEXT,
  file_size INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE items ADD COLUMN IF NOT EXISTS features TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE items ADD COLUMN IF NOT EXISTS features_auto BOOLEAN NOT NULL DEFAULT true;
CREATE INDEX IF NOT EXISTS items_type_idx ON items(type);
CREATE INDEX IF NOT EXISTS items_updated_idx ON items(updated_at DESC);

CREATE TABLE IF NOT EXISTS files (
  item_id INT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  data BYTEA NOT NULL,
  extracted_text TEXT
);

CREATE TABLE IF NOT EXISTS comments (
  id SERIAL PRIMARY KEY,
  item_id INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  author_id INT REFERENCES users(id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS votes (
  item_id INT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (item_id, user_id)
);

CREATE TABLE IF NOT EXISTS activity (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  item_id INT REFERENCES items(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activity_created_idx ON activity(created_at DESC);

CREATE TABLE IF NOT EXISTS sim_layouts (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_by INT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS digests (
  id SERIAL PRIMARY KEY,
  days INT NOT NULL,
  content TEXT NOT NULL,
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

async function migrate() {
  await pool.query(SCHEMA);
  // Tag older items with smart home features (keyword guess) if nobody has tagged them yet
  const { guessFeatures } = require('./features');
  const { rows } = await pool.query(`SELECT id, title, body, tags, ai_summary FROM items WHERE features = '{}' AND features_auto`);
  for (const r of rows) {
    const f = guessFeatures(r.title, r.body, (r.tags || []).join(' '), r.ai_summary);
    if (f.length) await pool.query(`UPDATE items SET features=$2 WHERE id=$1`, [r.id, f]);
  }
}

const q = (text, params) => pool.query(text, params);

module.exports = { pool, q, migrate };
