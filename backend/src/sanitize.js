import sanitizeHtml from 'sanitize-html';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLOR_RE = [/^#[0-9a-f]{3,8}$/i, /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\)$/i];

// Allowlist estrita, espelhando o que o editor (Quill) produz.
const OPTIONS = {
  allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'a', 'ol', 'ul', 'li', 'h1', 'h2', 'h3',
    'blockquote', 'pre', 'code', 'span', 'img'],
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
    li: ['data-list'],
    img: ['src', 'data-att-id', 'alt'],
    pre: ['spellcheck'],
    // A cor vai na tag mais externa do trecho: <span> ou, com negrito/itálico/etc., <strong>, <em>...
    '*': ['class', 'style'],
  },
  allowedClasses: {
    '*': ['ql-font-*', 'ql-align-*', 'ql-indent-*', 'ql-size-*', 'ql-syntax', 'ql-code-block', 'ql-ui'],
  },
  allowedStyles: { '*': { color: COLOR_RE, 'background-color': COLOR_RE } },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowedSchemesByTag: { img: ['att'] },
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  transformTags: {
    a: (tagName, attribs) => ({
      tagName, attribs: { ...attribs, target: '_blank', rel: 'noopener noreferrer nofollow' },
    }),
  },
  exclusiveFilter: (frame) => {
    if (frame.tag === 'li' && frame.attribs['data-list'] &&
      !['bullet', 'ordered', 'checked', 'unchecked'].includes(frame.attribs['data-list'])) return true;
    // Imagens só podem apontar para anexos do próprio sistema: <img src="att:UUID" data-att-id="UUID">
    if (frame.tag === 'img') {
      const id = frame.attribs['data-att-id'];
      return !id || !UUID_RE.test(id) || frame.attribs.src !== `att:${id}`;
    }
    return false;
  },
};

export function sanitizeNoteHtml(html) {
  if (typeof html !== 'string') return '';
  return sanitizeHtml(html, OPTIONS);
}

export function htmlToText(html) {
  return sanitizeHtml(String(html || '').replace(/<\/(p|li|h[1-3]|blockquote|pre)>/gi, '$& ').replace(/<br\s*\/?>/gi, ' '),
    { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}

// Texto puro (títulos, nomes): remove caracteres de controle e limita tamanho.
// Escapar fica a cargo de quem renderiza (o app nunca usa innerHTML para esses campos).
export function cleanText(value, max = 200) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

export const isUuid = (v) => typeof v === 'string' && UUID_RE.test(v);
