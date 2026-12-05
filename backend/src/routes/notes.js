import { Router } from 'express';
import { query, pool } from '../db.js';
import { requireAuth, HttpError, ah } from '../auth.js';
import { sanitizeNoteHtml, htmlToText, cleanText, isUuid } from '../sanitize.js';

const router = Router();
router.use(requireAuth);

const COLORS = ['default', 'yellow', 'green', 'blue', 'pink', 'purple', 'orange'];

const NOTE_COLUMNS = `n.id, n.owner_id, u.name AS owner_name, u.email AS owner_email, n.title, n.content_html,
  n.content_text, n.color, n.visibility, n.created_at, n.updated_at`;

function parseDate(value, fallback) {
  const d = value ? new Date(value) : null;
  if (!d || Number.isNaN(d.getTime())) return fallback;
  return d > new Date() ? new Date() : d; // não aceita datas no futuro
}

function searchClause(q, params) {
  if (!q) return '';
  params.push(`%${String(q).replace(/[%_\\]/g, '\\$&')}%`);
  return ` AND (n.title ILIKE $${params.length} OR n.content_text ILIKE $${params.length})`;
}

async function sharesOf(noteIds) {
  if (!noteIds.length) return new Map();
  const { rows } = await query(
    `SELECT s.note_id, u.id, u.name, u.email FROM note_shares s JOIN users u ON u.id = s.recipient_id
     WHERE s.note_id = ANY($1::uuid[]) ORDER BY u.name`, [noteIds]);
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.note_id)) map.set(r.note_id, []);
    map.get(r.note_id).push({ id: r.id, name: r.name, email: r.email });
  }
  return map;
}

// Notas do usuário (inclui as removidas desde `since`, para sincronizar exclusões).
router.get('/', ah(async (req, res) => {
  const params = [req.userId];
  let sql = `SELECT ${NOTE_COLUMNS} FROM notes n JOIN users u ON u.id = n.owner_id
             WHERE n.owner_id = $1 AND n.deleted_at IS NULL`;
  sql += searchClause(req.query.q, params);
  sql += ' ORDER BY n.updated_at DESC';
  const { rows } = await query(sql, params);
  const shares = await sharesOf(rows.map((r) => r.id));
  res.json({ notes: rows.map((r) => ({ ...r, shared_with: shares.get(r.id) || [] })) });
}));

router.get('/shared', ah(async (req, res) => {
  const params = [req.userId];
  let sql = `SELECT ${NOTE_COLUMNS}, s.shared_at, s.permission FROM note_shares s
             JOIN notes n ON n.id = s.note_id JOIN users u ON u.id = n.owner_id
             WHERE s.recipient_id = $1 AND n.deleted_at IS NULL`;
  sql += searchClause(req.query.q, params);
  sql += ' ORDER BY n.updated_at DESC';
  const { rows } = await query(sql, params);
  res.json({ notes: rows });
}));

export async function canReadNote(noteId, userId) {
  const { rows } = await query(
    `SELECT n.owner_id, n.visibility,
       EXISTS (SELECT 1 FROM note_shares s WHERE s.note_id = n.id AND s.recipient_id = $2) AS shared
     FROM notes n WHERE n.id = $1 AND n.deleted_at IS NULL`, [noteId, userId]);
  const n = rows[0];
  return Boolean(n && (n.owner_id === userId || n.visibility === 'public' || n.shared));
}

router.get('/:id', ah(async (req, res) => {
  if (!isUuid(req.params.id) || !(await canReadNote(req.params.id, req.userId))) {
    throw new HttpError(404, 'Nota não encontrada');
  }
  const { rows } = await query(`SELECT ${NOTE_COLUMNS} FROM notes n JOIN users u ON u.id = n.owner_id WHERE n.id = $1`,
    [req.params.id]);
  const note = rows[0];
  if (note.owner_id === req.userId) note.shared_with = (await sharesOf([note.id])).get(note.id) || [];
  res.json({ note });
}));

// Upsert idempotente: o id vem do aparelho. Última escrita vence (por updated_at).
router.put('/:id', ah(async (req, res) => {
  const { id } = req.params;
  if (!isUuid(id)) throw new HttpError(400, 'id inválido');
  const b = req.body || {};
  const contentHtml = sanitizeNoteHtml(b.content_html);
  if (contentHtml.length > 2_000_000) throw new HttpError(413, 'Nota muito grande');
  const now = new Date();
  const values = {
    title: cleanText(b.title, 200),
    content_html: contentHtml,
    content_text: htmlToText(contentHtml).slice(0, 20000),
    color: COLORS.includes(b.color) ? b.color : 'default',
    visibility: b.visibility === 'public' ? 'public' : 'private',
    created_at: parseDate(b.created_at, now),
    updated_at: parseDate(b.updated_at, now),
  };

  const { rows: existing } = await query('SELECT owner_id, updated_at, deleted_at FROM notes WHERE id = $1', [id]);
  const cur = existing[0];
  if (cur && cur.owner_id !== req.userId) throw new HttpError(404, 'Nota não encontrada');
  if (cur?.deleted_at) throw new HttpError(410, 'Nota excluída');

  let applied = true;
  if (!cur) {
    await query(
      `INSERT INTO notes (id, owner_id, title, content_html, content_text, color, visibility, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, req.userId, values.title, values.content_html, values.content_text, values.color, values.visibility,
        values.created_at, values.updated_at]);
  } else if (values.updated_at >= cur.updated_at) {
    await query(
      `UPDATE notes SET title=$2, content_html=$3, content_text=$4, color=$5, visibility=$6, updated_at=$7 WHERE id=$1`,
      [id, values.title, values.content_html, values.content_text, values.color, values.visibility, values.updated_at]);
  } else {
    applied = false; // versão do servidor é mais nova
  }
  const { rows } = await query(`SELECT ${NOTE_COLUMNS} FROM notes n JOIN users u ON u.id = n.owner_id WHERE n.id = $1`, [id]);
  res.status(cur ? 200 : 201).json({ note: rows[0], applied });
}));

router.delete('/:id', ah(async (req, res) => {
  if (!isUuid(req.params.id)) throw new HttpError(400, 'id inválido');
  await query(
    'UPDATE notes SET deleted_at = now() WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL',
    [req.params.id, req.userId]);
  // Idempotente: excluir algo já excluído (ou inexistente) também responde 204.
  res.status(204).end();
}));

// Define a lista completa de destinatários (substitui a anterior).
router.put('/:id/shares', ah(async (req, res) => {
  const { id } = req.params;
  if (!isUuid(id)) throw new HttpError(400, 'id inválido');
  const ids = Array.isArray(req.body?.user_ids) ? [...new Set(req.body.user_ids.filter(isUuid))] : null;
  if (!ids) throw new HttpError(400, 'user_ids deve ser uma lista');
  if (ids.length > 200) throw new HttpError(400, 'Destinatários demais');

  const { rows } = await query('SELECT owner_id FROM notes WHERE id = $1 AND deleted_at IS NULL', [id]);
  if (!rows[0] || rows[0].owner_id !== req.userId) throw new HttpError(404, 'Nota não encontrada');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM note_shares WHERE note_id = $1 AND NOT (recipient_id = ANY($2::uuid[]))', [id, ids]);
    if (ids.length) {
      await client.query(
        `INSERT INTO note_shares (note_id, recipient_id)
         SELECT $1, u.id FROM users u WHERE u.id = ANY($2::uuid[]) AND u.id <> $3
         ON CONFLICT (note_id, recipient_id) DO NOTHING`, [id, ids, req.userId]);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  res.json({ shared_with: (await sharesOf([id])).get(id) || [] });
}));

export default router;
