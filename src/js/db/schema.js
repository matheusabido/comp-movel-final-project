// Esquema local (SQLite). Cada item de MIGRATIONS é aplicado uma única vez, em ordem.
export const MIGRATIONS = [
  [
    [`CREATE TABLE IF NOT EXISTS session (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      token TEXT NOT NULL,
      user_created_at TEXT,
      logged_in_at TEXT NOT NULL
    )`],
    // Notas próprias (todas), compartilhadas comigo e as públicas abertas recentemente.
    [`CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      owner_name TEXT,
      owner_email TEXT,
      title TEXT NOT NULL DEFAULT '',
      content_html TEXT NOT NULL DEFAULT '',
      content_text TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT 'default',
      visibility TEXT NOT NULL DEFAULT 'private',
      origin TEXT NOT NULL DEFAULT 'own',
      shared_with TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_opened_at TEXT,
      dirty INTEGER NOT NULL DEFAULT 0,
      synced_at TEXT
    )`],
    ['CREATE INDEX IF NOT EXISTS notes_origin_idx ON notes (origin, updated_at)'],
    ['CREATE INDEX IF NOT EXISTS notes_opened_idx ON notes (last_opened_at)'],
    // Dados básicos dos amigos (para uso offline).
    [`CREATE TABLE IF NOT EXISTS friends (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT,
      friends_since TEXT,
      pending INTEGER NOT NULL DEFAULT 0
    )`],
    // Imagens em base64: as criadas offline (uploaded = 0) e cache das baixadas.
    [`CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY,
      note_id TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      data_base64 TEXT NOT NULL,
      uploaded INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )`],
    ['CREATE INDEX IF NOT EXISTS attachments_note_idx ON attachments (note_id)'],
    // Ações feitas offline, enviadas ao servidor quando houver conexão.
    [`CREATE TABLE IF NOT EXISTS sync_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      payload TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT
    )`],
    ['CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)'],
  ],
];
