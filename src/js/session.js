import { openDatabase } from './db/local.js';
import { session, meta, queue } from './db/repo.js';
import { api, setToken } from './api.js';
import { store, dataChanged } from './store.js';
import { isOnline, onConnectivityChange, confirm } from './platform.js';
import { syncNow, refreshPending, startAutoSync, stopAutoSync } from './sync.js';

function applySession(s) {
  setToken(s?.token || null);
  store.user = s ? { id: s.user_id, name: s.name, email: s.email, created_at: s.user_created_at } : null;
}

export async function boot() {
  await openDatabase();
  store.online = isOnline();
  onConnectivityChange((online) => {
    store.online = online;
    if (online) syncNow();
  });
  // A sessão fica salva no SQLite: o app abre direto, mesmo offline.
  applySession(await session.current());
  store.lastSyncAt = await meta.get('last_sync_at');
  await refreshPending();
  store.ready = true;
  if (store.user) {
    startAutoSync();
    syncNow();
  }
}

async function start(res) {
  await session.save(res);
  applySession(await session.current());
  dataChanged();
  startAutoSync();
  await syncNow();
}

export async function login(email, password) {
  await start(await api.login(email.trim(), password));
}

export async function register(name, email, password) {
  await start(await api.register(name.trim(), email.trim(), password));
}

export async function logout() {
  const pending = await queue.count();
  if (pending > 0) {
    const ok = await confirm(
      `Você tem ${pending} alteração(ões) ainda não sincronizada(s). Se sair agora elas serão perdidas.`,
      'Sair da conta', { ok: 'Sair mesmo assim' });
    if (!ok) return false;
  }
  stopAutoSync();
  await session.clearAll();
  applySession(null);
  await refreshPending();
  dataChanged();
  return true;
}
