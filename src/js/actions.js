// Ações do usuário: sempre gravam no SQLite primeiro e enfileiram a sincronização.
import { notes, friends, attachments, queue } from './db/repo.js';
import { api, ApiError, NetworkError } from './api.js';
import { store, dataChanged } from './store.js';
import { enqueue, refreshPending, scheduleSync } from './sync.js';
import { sanitizeNoteHtml, htmlToText, attachmentIds } from './html.js';
import { uuid, parseBase64 } from './util.js';

export const isEmptyNote = (n) => !n.title.trim() && !n.content_text && !attachmentIds(n.content_html).length;

export async function createNote() {
  return notes.create(store.user);
}

/** Salva título/conteúdo/cor/visibilidade. Notas vazias nunca enviadas não vão para o servidor. */
export async function saveNote(id, fields) {
  const clean = { ...fields };
  if ('content_html' in clean) {
    clean.content_html = sanitizeNoteHtml(clean.content_html);
    clean.content_text = htmlToText(clean.content_html);
  }
  if ('title' in clean) clean.title = String(clean.title).slice(0, 200);
  await notes.update(id, clean);
  const n = await notes.get(id);
  if (!isEmptyNote(n) || n.synced_at) await enqueue('note.upsert', id);
  dataChanged();
  return n;
}

/** Ao sair do editor: descarta nota nova que ficou vazia. */
export async function discardIfEmpty(id) {
  const n = await notes.get(id);
  if (n && n.origin === 'own' && isEmptyNote(n) && !n.synced_at) {
    await notes.remove(id);
    await queue.pushNoteDelete(id, false);
    await refreshPending();
    dataChanged();
    return true;
  }
  return false;
}

export async function deleteNote(id) {
  const n = await notes.get(id);
  if (!n) return;
  // Se já foi (ou pode estar sendo) enviada, enfileira a exclusão; o DELETE do servidor é idempotente.
  const mayExistRemotely = Boolean(n.synced_at) || (await queue.has('note.upsert', id));
  await notes.remove(id);
  await queue.pushNoteDelete(id, mayExistRemotely);
  await refreshPending();
  scheduleSync();
  dataChanged();
}

/** Define com quais amigos a nota é compartilhada (somente leitura). */
export async function setNoteShares(id, userIds) {
  const list = (await Promise.all(userIds.map((uid) => friends.get(uid)))).filter(Boolean)
    .map((f) => ({ id: f.id, name: f.name, email: f.email }));
  await notes.setSharedWith(id, list);
  const n = await notes.get(id);
  if (!n.synced_at || n.dirty) await enqueue('note.upsert', id); // a nota precisa existir no servidor antes
  await enqueue('note.shares', id, { user_ids: list.map((u) => u.id) });
  dataChanged();
}

/** Abre uma nota: local primeiro; se não houver, busca no servidor e guarda em cache. */
export async function loadNote(id) {
  let n = await notes.get(id);
  if (!n) {
    if (!store.online) throw new Error('Esta nota não está disponível offline.');
    try {
      const { note } = await api.getNote(id);
      const origin = note.owner_id === store.user.id ? 'own' : note.visibility === 'public' ? 'public' : 'shared';
      await notes.upsertRemote(note, origin);
      n = await notes.get(id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) throw new Error('Nota não encontrada ou sem permissão.');
      if (err instanceof NetworkError) throw new Error('Esta nota não está disponível offline.');
      throw err;
    }
  }
  await notes.touchOpened(id);
  await notes.pruneCache();
  return n;
}

/* ---------- Amigos ---------- */
export async function addFriend(user) {
  await friends.upsert(user, 1);
  await enqueue('friend.add', user.id);
  dataChanged();
}

export async function removeFriend(userId) {
  await friends.remove(userId);
  await enqueue('friend.remove', userId);
  dataChanged();
}

/* ---------- Imagens ---------- */
export async function addImage(noteId, { base64, mime }) {
  const id = uuid();
  await attachments.add({ id, noteId, mime, base64: parseBase64(base64).base64, uploaded: 0 });
  await enqueue('attachment.upload', id, { note_id: noteId });
  return id;
}

const blobToBase64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1]);
  r.onerror = reject;
  r.readAsDataURL(blob);
});

const inflight = new Map();
/** Retorna data URL da imagem (cache SQLite; senão baixa do servidor). null se indisponível. */
export function resolveAttachment(id, noteId) {
  if (inflight.has(id)) return inflight.get(id);
  const p = (async () => {
    const local = await attachments.get(id);
    if (local) return `data:${local.mime_type};base64,${parseBase64(local.data_base64).base64}`;
    if (!store.online) return null;
    try {
      const blob = await api.downloadAttachment(id);
      const base64 = await blobToBase64(blob);
      const mime = /^image\/(jpeg|png|webp|gif)$/.test(blob.type) ? blob.type : 'image/jpeg';
      await attachments.add({ id, noteId: noteId || '', mime, base64, uploaded: 1 });
      return `data:${mime};base64,${base64}`;
    } catch {
      return null;
    }
  })().finally(() => inflight.delete(id));
  inflight.set(id, p);
  return p;
}
