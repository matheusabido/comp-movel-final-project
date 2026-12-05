import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { query } from '../db.js';
import { signToken, requireAuth, HttpError, ah } from '../auth.js';
import { cleanText } from '../sanitize.js';

const router = Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const limiter = rateLimit({ windowMs: 60_000, limit: Number(process.env.AUTH_RATE_LIMIT || 30), standardHeaders: true, legacyHeaders: false });

export const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, created_at: u.created_at });

router.post('/register', limiter, ah(async (req, res) => {
  const name = cleanText(req.body?.name, 80);
  const email = cleanText(req.body?.email, 160).toLowerCase();
  const password = String(req.body?.password ?? '');
  if (!name) throw new HttpError(400, 'Informe seu nome');
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'E-mail inválido');
  if (password.length < 6) throw new HttpError(400, 'A senha deve ter pelo menos 6 caracteres');
  if (password.length > 200) throw new HttpError(400, 'Senha muito longa');

  const hash = await bcrypt.hash(password, 10);
  try {
    const { rows } = await query(
      'INSERT INTO users (email, password_hash, name) VALUES ($1, $2, $3) RETURNING *', [email, hash, name]);
    res.status(201).json({ token: signToken(rows[0]), user: publicUser(rows[0]) });
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'Já existe uma conta com este e-mail');
    throw err;
  }
}));

router.post('/login', limiter, ah(async (req, res) => {
  const email = cleanText(req.body?.email, 160).toLowerCase();
  const password = String(req.body?.password ?? '');
  const { rows } = await query('SELECT * FROM users WHERE lower(email) = $1', [email]);
  const user = rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw new HttpError(401, 'E-mail ou senha incorretos');
  }
  res.json({ token: signToken(user), user: publicUser(user) });
}));

router.get('/me', requireAuth, ah(async (req, res) => {
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [req.userId]);
  if (!rows[0]) throw new HttpError(401, 'Usuário não existe mais');
  res.json({ user: publicUser(rows[0]) });
}));

export default router;
