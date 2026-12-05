// Sanitização no cliente (defesa em profundidade: o servidor também sanitiza).
import DOMPurify from 'dompurify';
import { isUuid } from './util.js';

const COLOR_STYLE = /^\s*(background-)?color\s*:\s*(#[0-9a-f]{3,8}|rgba?\([\d\s.,]+\))\s*;?\s*$/i;

const purifier = DOMPurify();
purifier.addHook('uponSanitizeAttribute', (node, data) => {
  if (data.attrName === 'style' && !COLOR_STYLE.test(data.attrValue)) data.keepAttr = false;
  if (data.attrName === 'class') {
    data.attrValue = data.attrValue.split(/\s+/).filter((c) => /^ql-[a-z0-9-]+$/.test(c)).join(' ');
  }
  if (data.attrName === 'data-list' && !['bullet', 'ordered', 'checked', 'unchecked'].includes(data.attrValue)) data.keepAttr = false;
});
purifier.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer nofollow');
  }
  // Imagens só de anexos do próprio app.
  if (node.tagName === 'IMG') {
    const id = node.getAttribute('data-att-id');
    if (!isUuid(id)) node.remove();
    else {
      for (const attr of [...node.attributes]) if (attr.name !== 'data-att-id') node.removeAttribute(attr.name);
      node.setAttribute('src', `att:${id}`);
    }
  }
});

const CONFIG = {
  ALLOWED_TAGS: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'a', 'ol', 'ul', 'li', 'h1', 'h2', 'h3', 'blockquote', 'pre', 'code', 'span', 'img'],
  ALLOWED_ATTR: ['href', 'target', 'rel', 'data-list', 'src', 'data-att-id', 'class', 'style', 'spellcheck'],
  // Esquemas permitidos em href/src. Atributos que não são URL ficam fora desse teste:
  ADD_URI_SAFE_ATTR: ['data-list', 'data-att-id', 'spellcheck'],
  ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|tel:|att:)/i,
  ALLOW_DATA_ATTR: false,
};

export function sanitizeNoteHtml(html) {
  return purifier.sanitize(String(html || ''), CONFIG);
}

/** HTML -> texto puro (para busca e prévia). Usa um documento inerte: nada é executado. */
export function htmlToText(html) {
  const doc = new DOMParser().parseFromString(`<body>${sanitizeNoteHtml(html)}</body>`, 'text/html');
  doc.querySelectorAll('p, li, h1, h2, h3, blockquote, pre, br').forEach((el) => el.append(' '));
  return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
}

export function attachmentIds(html) {
  const doc = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html');
  return [...doc.querySelectorAll('img[data-att-id]')].map((i) => i.getAttribute('data-att-id')).filter(isUuid);
}

/**
 * Prévia estruturada para o card: até `max` itens (texto, título, checklist, lista) + id da 1ª imagem.
 * Só extrai texto (textContent) — a renderização é feita pelo Vue, com escape.
 */
export function notePreview(html, max = 6) {
  const doc = new DOMParser().parseFromString(`<body>${sanitizeNoteHtml(html)}</body>`, 'text/html');
  const items = [];
  let total = 0; // blocos com texto (para indicar "+N" no card)
  for (const el of doc.body.children) {
    if (el.tagName === 'OL' || el.tagName === 'UL') total += [...el.children].filter((li) => li.textContent.trim()).length;
    else if (el.textContent.trim()) total += 1;
  }
  for (const el of doc.body.children) {
    if (items.length >= max) break;
    if (el.tagName === 'OL' || el.tagName === 'UL') {
      for (const li of el.children) {
        if (items.length >= max) break;
        const text = li.textContent.trim();
        if (!text) continue;
        const kind = li.getAttribute('data-list') || (el.tagName === 'UL' ? 'bullet' : 'ordered');
        items.push(kind === 'checked' || kind === 'unchecked'
          ? { type: 'check', checked: kind === 'checked', text }
          : { type: kind === 'ordered' ? 'ordered' : 'bullet', text });
      }
      continue;
    }
    const text = el.textContent.trim();
    if (text) items.push({ type: /^H[1-3]$/.test(el.tagName) ? 'heading' : 'text', text });
  }
  const img = doc.querySelector('img[data-att-id]');
  return { items, more: Math.max(0, total - items.length), image: img && isUuid(img.getAttribute('data-att-id')) ? img.getAttribute('data-att-id') : null };
}
