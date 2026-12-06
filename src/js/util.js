export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v) => typeof v === 'string' && UUID_RE.test(v);
export const nowIso = () => new Date().toISOString();

/**
 * Base64 puro a partir de base64 ou de data URL ("data:image/jpeg;base64,...").
 * O cordova-plugin-camera 8 devolve data URL; o app guarda e envia só o base64.
 * Retorna { base64, mime } (mime null se não vier na data URL).
 */
export function parseBase64(value) {
  const s = String(value || '').trim();
  const m = s.match(/^data:([^;,]+)?(?:;[^,]*)?;base64,/i);
  return m ? { base64: s.slice(m[0].length), mime: m[1] ? m[1].toLowerCase() : null } : { base64: s, mime: null };
}

// Escapa texto para os poucos lugares onde o Framework7 espera HTML (ex.: toast).
export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/);
  return ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

const AVATAR_COLORS = ['#E0892B', '#4C8C6B', '#4A79C9', '#C2547A', '#8A62C9', '#C9783A', '#3E9AA8'];
export function avatarColor(id) {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });
export function relativeDate(iso) {
  if (!iso) return '';
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return 'agora';
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), 'day');
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDate(iso) {
  return iso ? new Date(iso).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) : '';
}

export function debounce(fn, ms) {
  let t;
  const d = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  d.cancel = () => clearTimeout(t);
  return d;
}

export const NOTE_COLORS = [
  { id: 'default', label: 'Branco', bg: '#FFFFFF' },
  { id: 'yellow', label: 'Amarelo', bg: '#FFF3C4' },
  { id: 'orange', label: 'Laranja', bg: '#FFE2C6' },
  { id: 'pink', label: 'Rosa', bg: '#FADDE7' },
  { id: 'purple', label: 'Lilás', bg: '#E9E0FA' },
  { id: 'blue', label: 'Azul', bg: '#DCEAFB' },
  { id: 'green', label: 'Verde', bg: '#DAF1E1' },
];
export const noteBg = (color) => (NOTE_COLORS.find((c) => c.id === color) || NOTE_COLORS[0]).bg;
