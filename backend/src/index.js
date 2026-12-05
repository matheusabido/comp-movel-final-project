import { createApp } from './app.js';
import { migrate } from './db.js';
import { ensureBucket } from './storage.js';
import { config } from './config.js';

async function retry(fn, label, attempts = 30) {
  for (let i = 1; ; i++) {
    try { return await fn(); } catch (err) {
      if (i >= attempts) throw err;
      console.log(`[boot] aguardando ${label} (${err.message})`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

await retry(migrate, 'postgres');
await retry(ensureBucket, 's3');
createApp().listen(config.port, () => console.log(`[api] ouvindo na porta ${config.port}`));
