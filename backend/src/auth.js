import jwt from 'jsonwebtoken';
import { config } from './config.js';

export const signToken = (user) =>
  jwt.sign({ sub: user.id, email: user.email }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });

export function requireAuth(req, res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return res.status(401).json({ error: 'Não autenticado' });
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    req.userId = payload.sub;
    next();
  } catch {
    res.status(401).json({ error: 'Sessão expirada' });
  }
}

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Envolve handlers async para encaminhar erros ao middleware de erro.
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
