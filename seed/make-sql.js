// Prints the schema + seed as SQL statements (JSON array) — used once to seed the Neon database.
const papers = require('./papers');
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../db.js', 'utf8');
const schema = src.match(/const SCHEMA = `([\s\S]*?)`;/)[1];
const stmts = schema.split(';').map((s) => s.trim()).filter(Boolean);
const lit = (v) => (v === null || v === undefined ? 'NULL' : `$q$${v}$q$`);
const arr = (a) => `ARRAY[${a.map(lit).join(',')}]::text[]`;
for (const p of papers) {
  stmts.push(`INSERT INTO items(type,title,body,url,tags,disabilities,status,ai_summary,ai_status)
SELECT 'paper',${lit(p.title)},${lit(p.body)},${lit(p.url)},${arr(p.tags)},${arr(p.disabilities)},${lit(p.status)},${lit(p.summary)},'done'
WHERE NOT EXISTS (SELECT 1 FROM items WHERE title=${lit(p.title)})`);
}
process.stdout.write(JSON.stringify(stmts));
