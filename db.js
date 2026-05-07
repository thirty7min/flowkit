const path = require('path');
const Database = require('better-sqlite3');

const dbPath = path.join(__dirname, 'data.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS flows (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    position INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS nodes (
    id TEXT PRIMARY KEY,
    flow_id INTEGER NOT NULL,
    template_key TEXT,
    label TEXT NOT NULL,
    subtitle TEXT,
    color TEXT DEFAULT 'neutral',
    data TEXT,
    x REAL NOT NULL DEFAULT 0,
    y REAL NOT NULL DEFAULT 0,
    width REAL DEFAULT 220,
    height REAL DEFAULT 120,
    FOREIGN KEY (flow_id) REFERENCES flows(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS edges (
    id TEXT PRIMARY KEY,
    flow_id INTEGER NOT NULL,
    from_node_id TEXT NOT NULL,
    to_node_id TEXT NOT NULL,
    label TEXT,
    style TEXT DEFAULT 'solid',
    FOREIGN KEY (flow_id) REFERENCES flows(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    template_key TEXT NOT NULL,
    name TEXT NOT NULL,
    color TEXT DEFAULT 'neutral',
    data TEXT,
    position INTEGER DEFAULT 0,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_flows_project ON flows(project_id);
  CREATE INDEX IF NOT EXISTS idx_nodes_flow ON nodes(flow_id);
  CREATE INDEX IF NOT EXISTS idx_edges_flow ON edges(flow_id);
  CREATE INDEX IF NOT EXISTS idx_templates_project ON templates(project_id);

  CREATE TABLE IF NOT EXISTS sections (
    id TEXT PRIMARY KEY,
    flow_id INTEGER NOT NULL,
    name TEXT,
    x REAL,
    y REAL,
    width REAL,
    height REAL,
    auto_size INTEGER DEFAULT 1,
    FOREIGN KEY (flow_id) REFERENCES flows(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_sections_flow ON sections(flow_id);

  CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    flow_id INTEGER NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    meta TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (flow_id) REFERENCES flows(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_chat_flow ON chat_messages(flow_id);
`);

/* ============================================================
   SLUGS — 8-char URL-safe identifiers for projects and flows
   ============================================================ */
const SLUG_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
function genSlug() {
  let s = '';
  for (let i = 0; i < 8; i++) s += SLUG_ALPHABET[Math.floor(Math.random() * 36)];
  return s;
}
db.genSlug = genSlug;

function ensureColumn(table, col, type) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some(c => c.name === col)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
  }
}
function backfillSlugs(table) {
  const rows = db.prepare(`SELECT id FROM ${table} WHERE slug IS NULL OR slug = ''`).all();
  if (!rows.length) return;
  const upd = db.prepare(`UPDATE ${table} SET slug = ? WHERE id = ?`);
  rows.forEach(r => {
    let s; let attempts = 0;
    do { s = genSlug(); attempts++; }
    while (db.prepare(`SELECT 1 FROM ${table} WHERE slug = ?`).get(s) && attempts < 5);
    upd.run(s, r.id);
  });
}
ensureColumn('projects', 'slug', 'TEXT');
ensureColumn('flows', 'slug', 'TEXT');
ensureColumn('nodes', 'group_id', 'TEXT');
ensureColumn('nodes', 'section_id', 'TEXT');
ensureColumn('nodes', 'parent_id', 'TEXT');
ensureColumn('edges', 'from_side', 'TEXT');
ensureColumn('edges', 'to_side', 'TEXT');
backfillSlugs('projects');
backfillSlugs('flows');
db.exec(`
  CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_slug ON projects(slug);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_flows_slug ON flows(slug);
`);

module.exports = db;
