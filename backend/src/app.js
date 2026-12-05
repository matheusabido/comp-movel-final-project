import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { HttpError } from './auth.js';
import authRoutes from './routes/auth.js';
import notesRoutes from './routes/notes.js';
import usersRoutes from './routes/users.js';
import attachmentRoutes from './routes/attachments.js';
import { pool } from './db.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({
    origin: (origin, cb) => cb(null, !origin || config.corsOrigins.includes('*') || config.corsOrigins.includes(origin)),
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Note-Id'],
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    maxAge: 600,
  }));
  app.use(express.json({ limit: '3mb' }));

  app.get('/health', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ ok: true });
  });
  app.use('/auth', authRoutes);
  app.use('/notes', notesRoutes);
  app.use('/', attachmentRoutes);
  app.use('/', usersRoutes);

  app.use((_req, res) => res.status(404).json({ error: 'Rota não encontrada' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Arquivo muito grande' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido' });
    console.error(err);
    res.status(500).json({ error: 'Erro interno' });
  });
  return app;
}
