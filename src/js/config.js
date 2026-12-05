// URL do backend. Padrão: http://localhost:3000 (no celular, use `adb reverse tcp:3000 tcp:3000`).
// Pode ser trocada no app (tela de login > Servidor) ou no build com VITE_API_URL.
const DEFAULT_API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const KEY = 'notas.api_url';

export function getApiUrl() {
  return (localStorage.getItem(KEY) || DEFAULT_API_URL).replace(/\/+$/, '');
}

export function setApiUrl(url) {
  const clean = String(url || '').trim().replace(/\/+$/, '');
  if (!clean) localStorage.removeItem(KEY);
  else if (/^https?:\/\/[^\s]+$/i.test(clean)) localStorage.setItem(KEY, clean);
  else throw new Error('URL inválida (use http:// ou https://)');
}

// Quantas notas de outras pessoas (públicas) manter em cache além das compartilhadas.
export const RECENT_CACHE_LIMIT = 10;
