// Configuração do Quill (editor rich text).
import Quill from 'quill';
import 'quill/dist/quill.snow.css';
import { f7 } from 'framework7-vue';
import { isUuid, escapeHtml } from '../util.js';
import { prompt, alert, openExternal, normalizeUrl } from '../platform.js';
import { installPendingFormats, MARK } from './pending-formats.js';
import { resolveAttachment } from '../actions.js';

const Delta = Quill.import('delta');

/* ---- Fontes (arquivos embutidos no app, funcionam offline) ---- */
export const FONTS = [false, 'serif', 'mono', 'hand'];
const Font = Quill.import('formats/font');
Font.whitelist = FONTS.filter(Boolean);
Quill.register(Font, true);

// Minúsculas: o Quill compara com a whitelist exatamente como o valor do seletor.
export const TEXT_COLORS = [false, '#1f1e24', '#6b6875', '#d64545', '#e0892b', '#c9a227', '#3f9b5f', '#3b74c9', '#8a5cc9', '#c2547a'];
const ColorStyle = Quill.import('attributors/style/color');
ColorStyle.whitelist = TEXT_COLORS.filter(Boolean);
// O navegador devolve style.color como "rgb(214, 69, 69)", e o Quill confere a whitelist (hex) antes de
// converter: toda cor era descartada ao carregar/colar a nota. Converte para hex antes de conferir.
ColorStyle.value = function value(node) {
  let color = (node.style.color || '').trim().toLowerCase();
  const rgb = color.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/);
  if (rgb) color = `#${rgb.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
  return this.canAdd(node, color) ? color : '';
};
Quill.register(ColorStyle, true);

/* ---- Imagens: <img src="att:UUID" data-att-id="UUID">, conteúdo vem do SQLite/servidor ---- */
const PLACEHOLDER = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="100%" height="100%" rx="12" fill="#EFEBE3"/>' +
  '<text x="50%" y="52%" font-family="sans-serif" font-size="14" fill="#9A9488" text-anchor="middle">carregando imagem…</text></svg>');
const UNAVAILABLE = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="100%" height="100%" rx="12" fill="#EFEBE3"/>' +
  '<text x="50%" y="52%" font-family="sans-serif" font-size="14" fill="#9A9488" text-anchor="middle">imagem indisponível offline</text></svg>');

let currentNoteId = null;
export const setImageNote = (id) => { currentNoteId = id; };

const BaseImage = Quill.import('formats/image');
class AttachmentImage extends BaseImage {
  static create(value) {
    const node = super.create(PLACEHOLDER);
    node.setAttribute('alt', '');
    if (isUuid(value)) {
      node.setAttribute('data-att-id', value);
      resolveAttachment(value, currentNoteId).then((src) => { node.src = src || UNAVAILABLE; });
    }
    return node;
  }
  static value(node) { return node.getAttribute('data-att-id') || ''; }
  static formats() { return {}; }
}
AttachmentImage.blotName = 'image';
AttachmentImage.tagName = 'IMG';
Quill.register(AttachmentImage, true);

/**
 * Cria um editor.
 * @param {HTMLElement} el container do editor
 * @param {{readOnly?: boolean, onImage?: Function, onFiles?: Function, placeholder?: string}} opts
 */
export function createEditor(el, { readOnly = false, onImage, onFiles, placeholder = '' } = {}) {
  const quill = new Quill(el, {
    theme: 'snow',
    readOnly,
    placeholder,
    modules: {
      toolbar: readOnly ? false : {
        container: [
          [{ font: FONTS }, { header: [1, 2, false] }],
          ['bold', 'italic', 'underline', 'strike', { color: TEXT_COLORS }],
          [{ list: 'check' }, { list: 'bullet' }, { list: 'ordered' }],
          ['link', 'image'],
        ],
        handlers: { image: () => onImage?.(), link: () => editLink(quill) },
      },
      uploader: { handler: (_range, files) => onFiles?.(files) },
      clipboard: {},
    },
  });
  // Teclados Android (sugestão de palavras) mantêm o texto em "composição" sem avisar o Quill,
  // que continuaria mostrando o placeholder por cima. Esconde o placeholder enquanto houver texto/composição.
  const root = quill.root;
  // O Framework7 marca com .active-state o elemento tocado (span, a...): dentro do editor isso mexeria
  // nas tags do texto (até no meio de uma palavra em composição) e iria parar no conteúdo.
  root.classList.add('no-active-state');
  const syncTyping = () => root.classList.toggle('has-input', root.textContent.length > 0 || root.querySelector('img') !== null);
  root.addEventListener('compositionstart', () => root.classList.add('composing'));
  root.addEventListener('compositionend', () => { root.classList.remove('composing'); syncTyping(); });
  root.addEventListener('input', syncTyping);
  quill.on('text-change', syncTyping);

  installAndroidImeFixes(quill);
  if (!readOnly) quill.pendingFormats = installPendingFormats(quill);

  // Colagem: descarta imagens externas (só anexos do app são aceitos).
  quill.clipboard.addMatcher('IMG', (node) => (isUuid(node.getAttribute('data-att-id')) ? new Delta().insert({ image: node.getAttribute('data-att-id') }) : new Delta()));

  // Toque em link: no editor mostra opções; em modo leitura abre direto.
  quill.root.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || !quill.root.contains(a)) return;
    // Impede o roteador do Framework7 (que escuta cliques em <a> no documento) de tratar o link.
    e.preventDefault();
    e.stopPropagation();
    const href = a.getAttribute('href');
    if (readOnly) { openExternal(href); return; }
    quill.blur(); // fecha o teclado antes de mostrar as opções
    f7.actions.create({
      buttons: [
        [
          { text: escapeHtml(href), label: true },
          { text: 'Abrir link', icon: '<i class="material-icons">open_in_new</i>', onClick: () => openExternal(href) },
          { text: 'Editar link', icon: '<i class="material-icons">edit</i>', onClick: () => editLink(quill, a) },
          { text: 'Remover link', icon: '<i class="material-icons">link_off</i>', onClick: () => removeLink(quill, a) },
        ],
        [{ text: 'Cancelar', color: 'red' }],
      ],
    }).open();
  });

  const toolbar = quill.getModule('toolbar');
  if (toolbar) {
    const labels = {
      'ql-bold': 'Negrito', 'ql-italic': 'Itálico', 'ql-underline': 'Sublinhado', 'ql-strike': 'Tachado', 'ql-link': 'Link',
      'ql-image': 'Inserir foto',
    };
    toolbar.container.querySelectorAll('button').forEach((b) => {
      const cls = [...b.classList].find((c) => labels[c]);
      const label = cls ? labels[cls] : b.value === 'check' ? 'Lista de tarefas' : b.value === 'bullet' ? 'Lista' : b.value === 'ordered' ? 'Lista numerada' : '';
      if (label) { b.setAttribute('aria-label', label); b.setAttribute('title', label); }
    });
  }
  return quill;
}

/** Carrega HTML (já sanitizado) no editor sem passar por innerHTML no documento real. */
export function setEditorHtml(quill, html) {
  const delta = quill.clipboard.convert({ html: html || '' });
  quill.setContents(delta, 'silent');
  quill.history.clear();
}

/** HTML para salvar: imagens viram referências att:UUID (sem base64). */
/** Aplica formatos pendentes (usar ao sair do editor, nunca no meio da digitação). */
export function flushPendingFormats(quill) {
  quill?.pendingFormats?.flush();
}

export function getEditorHtml(quill) {
  const clone = quill.root.cloneNode(true);
  clone.querySelectorAll('img').forEach((img) => {
    const id = img.getAttribute('data-att-id');
    if (!isUuid(id)) { img.remove(); return; }
    img.setAttribute('src', `att:${id}`);
    img.removeAttribute('alt');
  });
  clone.querySelectorAll('.ql-ui').forEach((n) => n.remove());
  // Marcador de formatação no cursor (pending-formats.js) nunca vai para o conteúdo salvo.
  const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.data.includes(MARK)) n.data = n.data.split(MARK).join('');
  return clone.innerHTML === '<p><br></p>' ? '' : clone.innerHTML;
}

/* ---------- Links ---------- */
function linkRangeOf(quill, node) {
  const blot = Quill.find(node);
  return blot ? { index: quill.getIndex(blot), length: blot.length() } : null;
}

function removeLink(quill, node) {
  const r = linkRangeOf(quill, node);
  if (r) quill.formatText(r.index, r.length, 'link', false, 'user');
}

/** Cria/edita link: com texto selecionado vira link; sem seleção insere o próprio endereço. */
async function editLink(quill, existing) {
  let range = existing ? linkRangeOf(quill, existing) : quill.getSelection() || { index: Math.max(0, quill.getLength() - 1), length: 0 };
  if (!range) return;
  // Cursor dentro de um link existente: edita o link inteiro.
  if (!existing && range.length === 0) {
    const [leaf] = quill.getLeaf(range.index);
    let blot = leaf;
    while (blot && blot.statics?.blotName !== 'link' && blot !== quill.scroll) blot = blot.parent;
    if (blot && blot.statics?.blotName === 'link') range = { index: quill.getIndex(blot), length: blot.length() };
  }
  const current = range.length ? quill.getFormat(range).link || '' : '';
  const input = await prompt('Endereço do link (ex.: ufmt.br, nome@email.com)', 'Link', current);
  if (input === null) return;
  if (!input.trim()) { if (range.length) quill.formatText(range.index, range.length, 'link', false, 'user'); return; }
  const url = normalizeUrl(input);
  if (!url) { await alert('Endereço inválido. Use um site (ex.: ufmt.br), e-mail ou telefone.', 'Link'); return; }
  if (range.length) {
    quill.formatText(range.index, range.length, 'link', url, 'user');
    quill.setSelection(range.index + range.length, 0, 'silent');
  } else {
    const text = input.trim();
    quill.insertText(range.index, text, { link: url }, 'user');
    quill.insertText(range.index + text.length, ' ', { link: false }, 'user');
    quill.setSelection(range.index + text.length + 1, 0, 'silent');
  }
}

/* ---------- Teclados Android (IME) ----------
 * 1) Enquanto o teclado "compõe" uma palavra (texto sublinhado), mexer na formatação faz o teclado
 *    reinserir a palavra ao confirmar -> texto duplicado. Antes de qualquer ação da barra, a composição
 *    é encerrada (desfoca/refoca o editor sem fechar o teclado e mantém o cursor).
 * 2) O Enter do teclado virtual chega como keyCode 229 + beforeinput "insertParagraph", que o Quill não
 *    trata como Enter -> linha quebrada no lugar errado e formatação perdida. Ele é redirecionado para o
 *    tratamento de Enter do próprio Quill (mantém negrito/itálico/cor, continua listas e checklists).
 */
function installAndroidImeFixes(quill) {
  const root = quill.root;
  let composing = false;
  root.addEventListener('compositionstart', () => { composing = true; });
  root.addEventListener('compositionend', () => { composing = false; });

  function finishComposition() {
    if (!composing && !root.classList.contains('composing')) return;
    const sel = document.getSelection();
    const saved = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    root.blur(); // o navegador confirma a palavra em composição
    root.focus({ preventScroll: true });
    if (saved) { sel.removeAllRanges(); sel.addRange(saved); }
    composing = false;
    root.classList.remove('composing');
    quill.update('user');
    quill.selection.update('silent');
  }

  const toolbar = quill.getModule('toolbar');
  if (toolbar) {
    for (const type of ['pointerdown', 'touchstart', 'mousedown']) {
      toolbar.container.addEventListener(type, finishComposition, { capture: true, passive: true });
    }
  }

  root.addEventListener('beforeinput', (e) => {
    const isEnter = e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak'
      || (e.inputType === 'insertText' && e.data === '\n');
    if (!isEnter || !quill.isEnabled()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    quill.update('user');
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
  }, true);
}
