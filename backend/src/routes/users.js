import { Router } from 'express';
import { query } from '../db.js';
import { requireAuth, HttpError, ah } from '../auth.js';
import { cleanText, isUuid } from '../sanitize.js';
import { publicUser } from './auth.js';

const router = Router();
router.use(requireAuth);

// Busca de usuários por e-mail (para adicionar amigos).
router.get('/users/search', ah(async (req, res) => {
  const q = cleanText(req.query.q, 160).toLowerCase();
  if (q.length < 2) return res.json({ users: [] });
  const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
  const { rows } = await query(
    `SELECT u.id, u.email, u.name, u.created_at,
       EXISTS (SELECT 1 FROM friendships f WHERE f.user_id = $1 AND f.friend_id = u.id) AS is_friend
     FROM users u WHERE u.id <> $1 AND lower(u.email) LIKE $2
     ORDER BY (lower(u.email) = $3) DESC, u.email LIMIT 20`, [req.userId, like, q]);
  res.json({ users: rows });
}));

// Perfil: dados públicos + notas públicas.
router.get('/users/:id', ah(async (req, res) => {
  if (!isUuid(req.params.id)) throw new HttpError(404, 'Usuário não encontrado');
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [req.params.id]);
  if (!rows[0]) throw new HttpError(404, 'Usuário não encontrado');
  const { rows: notes } = await query(
    `SELECT n.id, n.owner_id, u.name AS owner_name, u.email AS owner_email, n.title, n.content_html, n.content_text,
       n.color, n.visibility, n.created_at, n.updated_at
     FROM notes n JOIN users u ON u.id = n.owner_id
     WHERE n.owner_id = $1 AND n.visibility = 'public' AND n.deleted_at IS NULL ORDER BY n.updated_at DESC`,
    [req.params.id]);
  const { rows: rel } = await query('SELECT 1 FROM friendships WHERE user_id = $1 AND friend_id = $2',
    [req.userId, req.params.id]);
  res.json({ user: publicUser(rows[0]), is_friend: rel.length > 0, notes });
}));

router.get('/friends', ah(async (req, res) => {
  const { rows } = await query(
    `SELECT u.id, u.email, u.name, u.created_at, f.created_at AS friends_since
     FROM friendships f JOIN users u ON u.id = f.friend_id WHERE f.user_id = $1 ORDER BY u.name`, [req.userId]);
  res.json({ friends: rows });
}));

// Adiciona amigo sem confirmação. Aceita user_id ou email. Idempotente.
router.post('/friends', ah(async (req, res) => {
  const { user_id: userId } = req.body || {};
  const email = cleanText(req.body?.email, 160).toLowerCase();
  const { rows } = isUuid(userId)
    ? await query('SELECT * FROM users WHERE id = $1', [userId])
    : await query('SELECT * FROM users WHERE lower(email) = $1', [email]);
  const friend = rows[0];
  if (!friend) throw new HttpError(404, 'Usuário não encontrado');
  if (friend.id === req.userId) throw new HttpError(400, 'Você não pode adicionar a si mesmo');
  const { rows: f } = await query(
    `INSERT INTO friendships (user_id, friend_id) VALUES ($1, $2)
     ON CONFLICT (user_id, friend_id) DO UPDATE SET user_id = EXCLUDED.user_id RETURNING created_at`,
    [req.userId, friend.id]);
  res.status(201).json({ friend: { ...publicUser(friend), friends_since: f[0].created_at } });
}));

router.delete('/friends/:id', ah(async (req, res) => {
  if (!isUuid(req.params.id)) throw new HttpError(400, 'id inválido');
  await query('DELETE FROM friendships WHERE user_id = $1 AND friend_id = $2', [req.userId, req.params.id]);
  res.status(204).end();
}));

export default router;
