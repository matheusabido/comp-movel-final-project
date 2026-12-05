// Cliente HTTP do backend.
import { getApiUrl } from './config.js';

let token = null;
export const setToken = (t) => { token = t; };

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
/** Falha de rede (servidor inacessível): a ação fica na fila para depois. */
export class NetworkError extends Error {}

async function request(method, path, { body, headers = {}, raw, blob = false, timeout = 15000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  let res;
  try {
    res = await fetch(getApiUrl() + path, {
      method,
      signal: ctrl.signal,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new NetworkError('Sem conexão com o servidor');
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 204) return null;
  if (blob && res.ok) return res.blob();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || `Erro ${res.status}`);
  return data;
}

const enc = encodeURIComponent;

export const api = {
  register: (name, email, password) => request('POST', '/auth/register', { body: { name, email, password } }),
  login: (email, password) => request('POST', '/auth/login', { body: { email, password } }),
  me: () => request('GET', '/auth/me'),

  listNotes: () => request('GET', '/notes'),
  listShared: () => request('GET', '/notes/shared'),
  getNote: (id) => request('GET', `/notes/${enc(id)}`),
  putNote: (note) => request('PUT', `/notes/${enc(note.id)}`, { body: note }),
  deleteNote: (id) => request('DELETE', `/notes/${enc(id)}`),
  setShares: (id, userIds) => request('PUT', `/notes/${enc(id)}/shares`, { body: { user_ids: userIds } }),

  searchUsers: (q) => request('GET', `/users/search?q=${enc(q)}`),
  getUser: (id) => request('GET', `/users/${enc(id)}`),
  listFriends: () => request('GET', '/friends'),
  addFriend: (userId) => request('POST', '/friends', { body: { user_id: userId } }),
  removeFriend: (userId) => request('DELETE', `/friends/${enc(userId)}`),

  uploadAttachment: (id, noteId, bytes, mime) => request('PUT', `/attachments/${enc(id)}`,
    { raw: bytes, headers: { 'Content-Type': mime, 'X-Note-Id': noteId }, timeout: 60000 }),
  downloadAttachment: (id) => request('GET', `/attachments/${enc(id)}`, { blob: true, timeout: 30000 }),
};
