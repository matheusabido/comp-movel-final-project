import { Router } from 'express';
import express from 'express';
import { query } from '../db.js';
import { requireAuth, HttpError, ah } from '../auth.js';
import { isUuid } from '../sanitize.js';
import { putObject, getObject } from '../storage.js';
import { config } from '../config.js';
import { canReadNote } from './notes.js';

const router = Router();
router.use(requireAuth);

const MIME = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

// Confere a assinatura real do arquivo (não confia só no Content-Type).
function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.toString('ascii', 0, 4) === 'GIF8') return 'image/gif';
  return null;
}

// PUT /attachments/:id  (id gerado no aparelho; corpo = bytes da imagem; X-Note-Id = nota dona)
router.put('/attachments/:id',
  express.raw({ type: Object.keys(MIME), limit: config.maxImageBytes }),
  ah(async (req, res) => {
    const { id } = req.params;
    const noteId = req.get('x-note-id');
    if (!isUuid(id) || !isUuid(noteId)) throw new HttpError(400, 'Parâmetros inválidos');
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Envie a imagem no corpo');
    const mime = sniff(req.body);
    if (!mime) throw new HttpError(415, 'Formato de imagem não suportado');

    const { rows: n } = await query('SELECT owner_id FROM notes WHERE id = $1 AND deleted_at IS NULL', [noteId]);
    if (!n[0]) throw new HttpError(409, 'A nota ainda não foi sincronizada');
    if (n[0].owner_id !== req.userId) throw new HttpError(404, 'Nota não encontrada');

    const { rows: existing } = await query('SELECT id, owner_id FROM attachments WHERE id = $1', [id]);
    if (existing[0]) {
      if (existing[0].owner_id !== req.userId) throw new HttpError(409, 'id em uso');
      return res.json({ attachment: { id } }); // idempotente
    }
    const key = `${req.userId}/${noteId}/${id}.${MIME[mime]}`;
    await putObject(key, req.body, mime);
    await query(
      `INSERT INTO attachments (id, note_id, owner_id, storage_key, mime_type, size_bytes) VALUES ($1,$2,$3,$4,$5,$6)`,
      [id, noteId, req.userId, key, mime, req.body.length]);
    res.status(201).json({ attachment: { id, mime_type: mime, size_bytes: req.body.length } });
  }));

// Baixa a imagem se o usuário puder ler a nota (dono, compartilhada ou pública).
router.get('/attachments/:id', ah(async (req, res) => {
  if (!isUuid(req.params.id)) throw new HttpError(404, 'Anexo não encontrado');
  const { rows } = await query('SELECT * FROM attachments WHERE id = $1', [req.params.id]);
  const att = rows[0];
  if (!att || !(await canReadNote(att.note_id, req.userId))) throw new HttpError(404, 'Anexo não encontrado');
  const body = await getObject(att.storage_key);
  res.set({
    'Content-Type': att.mime_type,
    'Content-Length': att.size_bytes,
    'Cache-Control': 'private, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'",
  });
  body.pipe(res);
}));

export default router;
