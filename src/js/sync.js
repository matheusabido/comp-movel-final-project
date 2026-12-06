// Sincronização offline-first:
//  - toda alteração é gravada primeiro no SQLite e enfileirada em sync_queue;
//  - quando há conexão, a fila é enviada (push) e os dados do servidor são baixados (pull).
import { api, ApiError, NetworkError } from './api.js';
import { notes, friends, attachments, queue, meta } from './db/repo.js';
import { store, dataChanged } from './store.js';
import { isOnline } from './platform.js';
import { debounce, parseBase64 } from './util.js';

const MAX_ATTEMPTS = 8;
let running = null;
let rerun = false;

export async function refreshPending() {
  store.pending = await queue.count();
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function handle(item) {
  const payload = JSON.parse(item.payload || '{}');
  switch (item.action) {
    case 'note.upsert': {
      const n = await notes.get(item.entity_id);
      if (!n || n.origin !== 'own') return;
      try {
        const res = await api.putNote({
          id: n.id, title: n.title, content_html: n.content_html, color: n.color,
          visibility: n.visibility, created_at: n.created_at, updated_at: n.updated_at,
        });
        if (res.applied === false) {
          // O servidor tinha uma versão mais nova (editada em outro aparelho): ela vence.
          await notes.upsertRemote({ ...res.note, shared_with: n.shared_with }, 'own');
        } else {
          await notes.markSynced(n.id, n.updated_at);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 410) { await notes.remove(n.id); return; } // excluída em outro aparelho
        throw err;
      }
      return;
    }
    case 'attachment.upload': {
      const a = await attachments.get(item.entity_id);
      if (!a || a.uploaded) return;
      await api.uploadAttachment(a.id, a.note_id, base64ToBytes(parseBase64(a.data_base64).base64), a.mime_type);
      await attachments.markUploaded(a.id);
      return;
    }
    case 'note.shares': {
      const res = await api.setShares(item.entity_id, payload.user_ids || []);
      await notes.setSharedWith(item.entity_id, res.shared_with);
      return;
    }
    case 'note.delete':
      await api.deleteNote(item.entity_id);
      return;
    case 'friend.add': {
      const res = await api.addFriend(item.entity_id);
      await friends.upsert(res.friend, 0);
      return;
    }
    case 'friend.remove':
      await api.removeFriend(item.entity_id);
      return;
    default:
  }
}

async function push() {
  for (const item of await queue.list()) {
    try {
      await handle(item);
      await queue.done(item.id);
    } catch (err) {
      if (err instanceof NetworkError) throw err; // sem rede: para tudo e tenta depois
      if (err instanceof ApiError && err.status === 401) throw err;
      // 409 (ex.: imagem antes da nota) é temporário; outros erros 4xx desistem após várias tentativas.
      await queue.fail(item.id, err.message);
      if (item.attempts + 1 >= MAX_ATTEMPTS && !(err instanceof ApiError && err.status === 409)) await queue.done(item.id);
    }
  }
}

async function pull(userId) {
  const [{ notes: own }, { notes: shared }, { friends: list }] = await Promise.all([api.listNotes(), api.listShared(), api.listFriends()]);

  const remoteIds = new Set(own.map((n) => n.id));
  for (const r of own) {
    const local = await notes.get(r.id);
    if (!local || !local.dirty) await notes.upsertRemote(r, 'own');
  }
  // Notas que sumiram do servidor (excluídas em outro aparelho).
  for (const local of await notes.listOwn(userId)) {
    if (!remoteIds.has(local.id) && local.synced_at && !local.dirty && !(await queue.hasAnyFor(local.id))) {
      await notes.remove(local.id);
    }
  }

  const sharedIds = new Set(shared.map((n) => n.id));
  for (const r of shared) await notes.upsertRemote(r, 'shared');
  for (const local of await notes.listShared()) if (!sharedIds.has(local.id)) await notes.remove(local.id);

  await friends.replaceAll(list);
  await notes.pruneCache();
}

async function runSync() {
  try {
    do {
      rerun = false;
      if (!store.user || !isOnline()) break;
      store.syncing = true;
      try {
        await push();
        await pull(store.user.id);
        store.lastSyncAt = new Date().toISOString();
        store.lastSyncError = null;
        await meta.set('last_sync_at', store.lastSyncAt);
      } catch (err) {
        store.lastSyncError = err instanceof NetworkError ? 'Servidor inacessível' : err.message;
        if (err instanceof ApiError && err.status === 401) store.lastSyncError = 'Sessão expirada: entre novamente';
        break;
      }
    } while (rerun);
  } finally {
    store.syncing = false;
    await refreshPending();
    dataChanged();
  }
}

/** Executa push + pull. Chamadas concorrentes são agrupadas em uma nova rodada. */
export function syncNow() {
  if (running) { rerun = true; return running; }
  // `.finally` é sempre assíncrono: `running` só é limpo depois de atribuído.
  running = runSync().finally(() => {
    running = null;
    if (rerun) { rerun = false; syncNow(); }
  });
  return running;
}

export const scheduleSync = debounce(() => { syncNow(); }, 800);

let timer = null;
export function startAutoSync() {
  clearInterval(timer);
  timer = setInterval(() => { if (store.online) syncNow(); }, 30000);
}
export function stopAutoSync() { clearInterval(timer); }

/** Enfileira e agenda envio. */
export async function enqueue(action, entityId, payload) {
  await queue.push(action, entityId, payload);
  await refreshPending();
  scheduleSync();
}
