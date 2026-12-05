// Repositórios sobre o SQLite local.
import { all, get, run, batch } from './local.js';
import { nowIso, uuid } from '../util.js';
import { RECENT_CACHE_LIMIT } from '../config.js';

/* ---------------- Sessão ---------------- */
export const session = {
  current: () => get('SELECT * FROM session ORDER BY logged_in_at DESC LIMIT 1'),
  async save({ token, user }) {
    await batch([
      ['DELETE FROM session'],
      ['INSERT INTO session (id, user_id, name, email, token, user_created_at, logged_in_at) VALUES (?,?,?,?,?,?,?)',
        [uuid(), user.id, user.name, user.email, token, user.created_at, nowIso()]],
    ]);
  },
  // Sair apaga todos os dados locais do usuário (privacidade em aparelho compartilhado).
  clearAll: () => batch(['DELETE FROM session', 'DELETE FROM notes', 'DELETE FROM friends',
    'DELETE FROM attachments', 'DELETE FROM sync_queue', 'DELETE FROM meta']),
};

/* ---------------- Meta (chave/valor) ---------------- */
export const meta = {
  get: async (key) => (await get('SELECT value FROM meta WHERE key = ?', [key]))?.value ?? null,
  set: (key, value) => run('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', [key, value]),
};

/* ---------------- Notas ---------------- */
const parseNote = (n) => n && { ...n, dirty: Boolean(n.dirty), shared_with: JSON.parse(n.shared_with || '[]') };

function searchSql(q, params) {
  if (!q) return '';
  // % e _ digitados pelo usuário são texto, não curingas do LIKE.
  const like = `%${q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  params.push(like, like);
  return " AND (lower(title) LIKE ? ESCAPE '\\' OR lower(content_text) LIKE ? ESCAPE '\\')";
}

export const notes = {
  async get(id) { return parseNote(await get('SELECT * FROM notes WHERE id = ?', [id])); },

  async listOwn(userId, q = '') {
    const params = [userId];
    const sql = `SELECT * FROM notes WHERE origin = 'own' AND owner_id = ?${searchSql(q, params)} ORDER BY updated_at DESC`;
    return (await all(sql, params)).map(parseNote);
  },
  async listShared(q = '') {
    const params = [];
    const sql = `SELECT * FROM notes WHERE origin = 'shared'${searchSql(q, params)} ORDER BY updated_at DESC`;
    return (await all(sql, params)).map(parseNote);
  },
  async listRecent(limit = 5) {
    return (await all('SELECT * FROM notes WHERE last_opened_at IS NOT NULL ORDER BY last_opened_at DESC LIMIT ?', [limit])).map(parseNote);
  },
  async listPublicOf(ownerId) {
    return (await all(`SELECT * FROM notes WHERE owner_id = ? AND visibility = 'public' ORDER BY updated_at DESC`, [ownerId])).map(parseNote);
  },

  async create(user) {
    const now = nowIso();
    const note = {
      id: uuid(), owner_id: user.id, owner_name: user.name, owner_email: user.email, title: '', content_html: '',
      content_text: '', color: 'default', visibility: 'private', origin: 'own', shared_with: [], created_at: now,
      updated_at: now, last_opened_at: now, dirty: true, synced_at: null,
    };
    await run(`INSERT INTO notes (id, owner_id, owner_name, owner_email, title, content_html, content_text, color, visibility,
      origin, shared_with, created_at, updated_at, last_opened_at, dirty) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
    [note.id, note.owner_id, note.owner_name, note.owner_email, '', '', '', 'default', 'private', 'own', '[]', now, now, now]);
    return note;
  },

  /** Alteração local feita pelo usuário: marca como "suja" para sincronizar. */
  async update(id, fields) {
    const allowed = ['title', 'content_html', 'content_text', 'color', 'visibility', 'shared_with'];
    const sets = [];
    const params = [];
    for (const k of allowed) {
      if (k in fields) {
        sets.push(`${k} = ?`);
        params.push(k === 'shared_with' ? JSON.stringify(fields[k]) : fields[k]);
      }
    }
    const updatedAt = nowIso();
    await run(`UPDATE notes SET ${sets.join(', ')}, updated_at = ?, dirty = 1 WHERE id = ?`, [...params, updatedAt, id]);
    return updatedAt;
  },

  setSharedWith: (id, list) => run('UPDATE notes SET shared_with = ? WHERE id = ?', [JSON.stringify(list), id]),
  touchOpened: (id) => run('UPDATE notes SET last_opened_at = ? WHERE id = ?', [nowIso(), id]),
  remove: (id) => batch([['DELETE FROM notes WHERE id = ?', [id]], ['DELETE FROM attachments WHERE note_id = ?', [id]]]),

  /** Grava a versão vinda do servidor (não marca como suja). */
  async upsertRemote(n, origin) {
    const existing = await get('SELECT last_opened_at FROM notes WHERE id = ?', [n.id]);
    await run(`INSERT OR REPLACE INTO notes (id, owner_id, owner_name, owner_email, title, content_html, content_text, color,
      visibility, origin, shared_with, created_at, updated_at, last_opened_at, dirty, synced_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?)`,
    [n.id, n.owner_id, n.owner_name, n.owner_email, n.title || '', n.content_html || '', n.content_text || '',
      n.color || 'default', n.visibility || 'private', origin, JSON.stringify(n.shared_with || []),
      new Date(n.created_at).toISOString(), new Date(n.updated_at).toISOString(), existing?.last_opened_at ?? null, nowIso()]);
  },

  /** Marca como sincronizada se não mudou desde o envio. */
  markSynced: (id, sentUpdatedAt) =>
    run('UPDATE notes SET dirty = 0, synced_at = ? WHERE id = ? AND updated_at = ?', [nowIso(), id, sentUpdatedAt]),

  /** Mantém em cache só as N notas públicas de terceiros abertas mais recentemente. */
  async pruneCache() {
    await run(`DELETE FROM notes WHERE origin = 'public' AND id NOT IN (
      SELECT id FROM notes WHERE origin = 'public' ORDER BY last_opened_at DESC LIMIT ?)`, [RECENT_CACHE_LIMIT]);
    await run('DELETE FROM attachments WHERE uploaded = 1 AND note_id NOT IN (SELECT id FROM notes)');
  },
};

/* ---------------- Amigos ---------------- */
export const friends = {
  list: (q = '') => {
    const like = `%${q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    return all("SELECT * FROM friends WHERE lower(name) LIKE ? ESCAPE '\\' OR lower(email) LIKE ? ESCAPE '\\' ORDER BY lower(name)", [like, like]);
  },
  get: (id) => get('SELECT * FROM friends WHERE id = ?', [id]),
  upsert: (f, pending = 0) => run(
    'INSERT OR REPLACE INTO friends (id, email, name, created_at, friends_since, pending) VALUES (?,?,?,?,?,?)',
    [f.id, f.email, f.name, f.created_at || null, f.friends_since || nowIso(), pending]),
  remove: (id) => run('DELETE FROM friends WHERE id = ?', [id]),
  /** Substitui a lista pelo que veio do servidor, preservando adições ainda não sincronizadas. */
  async replaceAll(list) {
    await batch([
      ['DELETE FROM friends WHERE pending = 0'],
      ...list.map((f) => ['INSERT OR REPLACE INTO friends (id, email, name, created_at, friends_since, pending) VALUES (?,?,?,?,?,0)',
        [f.id, f.email, f.name, f.created_at, f.friends_since]]),
    ]);
  },
};

/* ---------------- Anexos (imagens) ---------------- */
export const attachments = {
  get: (id) => get('SELECT * FROM attachments WHERE id = ?', [id]),
  add: ({ id, noteId, mime, base64, uploaded = 0 }) => run(
    'INSERT OR REPLACE INTO attachments (id, note_id, mime_type, data_base64, uploaded, created_at) VALUES (?,?,?,?,?,?)',
    [id, noteId, mime, base64, uploaded, nowIso()]),
  markUploaded: (id) => run('UPDATE attachments SET uploaded = 1 WHERE id = ?', [id]),
};

/* ---------------- Fila de sincronização ---------------- */
// Ordem de envio: amigos, notas, imagens (precisam da nota no servidor), compartilhamentos, exclusões.
const PRIORITY = `CASE action WHEN 'friend.add' THEN 0 WHEN 'friend.remove' THEN 0 WHEN 'note.upsert' THEN 1
  WHEN 'attachment.upload' THEN 2 WHEN 'note.shares' THEN 3 WHEN 'note.delete' THEN 4 ELSE 5 END`;

export const queue = {
  count: async () => (await get('SELECT COUNT(*) AS n FROM sync_queue')).n,
  list: () => all(`SELECT * FROM sync_queue ORDER BY ${PRIORITY}, id`),
  has: async (action, entityId) => Boolean(await get('SELECT 1 FROM sync_queue WHERE action = ? AND entity_id = ?', [action, entityId])),
  hasAnyFor: async (entityId) => Boolean(await get('SELECT 1 FROM sync_queue WHERE entity_id = ?', [entityId])),

  /** Enfileira uma ação, eliminando ações redundantes para a mesma entidade. */
  async push(action, entityId, payload = {}) {
    const stmts = [];
    if (action === 'note.upsert' || action === 'note.shares') {
      stmts.push(['DELETE FROM sync_queue WHERE action = ? AND entity_id = ?', [action, entityId]]);
    }
    if (action === 'friend.add' || action === 'friend.remove') {
      stmts.push(["DELETE FROM sync_queue WHERE action IN ('friend.add','friend.remove') AND entity_id = ?", [entityId]]);
    }
    stmts.push(['INSERT INTO sync_queue (action, entity_id, payload, created_at) VALUES (?,?,?,?)',
      [action, entityId, JSON.stringify(payload), nowIso()]]);
    await batch(stmts);
  },

  /** Nota excluída: descarta ações pendentes dela; se nunca chegou ao servidor, nem envia a exclusão. */
  async pushNoteDelete(noteId, everSynced) {
    const stmts = [["DELETE FROM sync_queue WHERE entity_id = ? AND action IN ('note.upsert','note.shares')", [noteId]],
      ["DELETE FROM sync_queue WHERE action = 'attachment.upload' AND payload LIKE ?", [`%${noteId}%`]]];
    if (everSynced) stmts.push(['INSERT INTO sync_queue (action, entity_id, payload, created_at) VALUES (?,?,?,?)', ['note.delete', noteId, '{}', nowIso()]]);
    await batch(stmts);
  },

  done: (id) => run('DELETE FROM sync_queue WHERE id = ?', [id]),
  fail: (id, error) => run('UPDATE sync_queue SET attempts = attempts + 1, last_error = ? WHERE id = ?', [String(error).slice(0, 300), id]),
};
