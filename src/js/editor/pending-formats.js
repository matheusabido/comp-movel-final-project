// Formatação "pendente" para o cursor (sem seleção), segura com teclados Android.
//
// Por padrão, ligar negrito sem selecionar texto faz o Quill inserir um "cursor formatado" no DOM.
// Teclados Android compõem a palavra (texto sublinhado) dentro dele e, quando o Quill mexe nesse
// trecho, o teclado reinsere a palavra -> texto duplicado / no lugar errado.
//
// Aqui, com o cursor sem seleção, os botões de formato NÃO mexem no DOM: o formato fica pendente
// (o botão já aparece ativo) e o texto digitado é registrado. A formatação só é aplicada quando a
// palavra termina (espaço/pontuação, Enter, toque na barra, cursor movido, saída do editor ou
// salvamento) — nunca enquanto o teclado ainda pode estar compondo aquela palavra.
const INLINE = ['bold', 'italic', 'underline', 'strike', 'color', 'font'];
const WORD_END = /[\s.,;:!?()[\]{}"'…«»—–-]/;

export function installPendingFormats(quill) {
  const toolbar = quill.getModule('toolbar');
  const root = quill.root;
  let pending = {}; // formatos para o texto que será digitado: { bold: true, color: '#d64545', italic: false ... }
  let anchor = null; // posição do cursor onde os formatos pendentes valem
  let segments = []; // [{ index, length, formats }] digitados e ainda não formatados

  const hasPending = () => Object.keys(pending).length > 0;

  /** Aplica a formatação aos trechos já digitados. */
  function flush() {
    if (!segments.length) return;
    const todo = segments;
    segments = [];
    for (const s of todo) {
      if (s.length > 0 && s.index + s.length <= quill.getLength()) quill.formatText(s.index, s.length, s.formats, 'user');
    }
  }

  function clear() {
    flush();
    pending = {};
    anchor = null;
  }

  /** Formatos efetivos no cursor = formatos do texto + pendentes. */
  function effective(range) {
    return { ...(range ? quill.getFormat(range) : {}), ...pending };
  }

  function refreshToolbar() {
    if (!toolbar || !hasPending()) return;
    const range = quill.getSelection();
    if (!range || range.length) return;
    const fmt = effective(range);
    for (const [name, input] of toolbar.controls) {
      if (!INLINE.includes(name)) continue;
      if (input.tagName === 'SELECT') {
        const value = fmt[name] || '';
        const option = [...input.options].find((o) => (o.value || '') === value) || [...input.options].find((o) => o.hasAttribute('selected'));
        if (option) input.selectedIndex = option.index;
      } else {
        input.classList.toggle('ql-active', Boolean(fmt[name]));
        input.setAttribute('aria-pressed', String(Boolean(fmt[name])));
      }
    }
    quill.theme?.pickers?.forEach((p) => p.update());
  }

  if (toolbar) {
    const originalUpdate = toolbar.update.bind(toolbar);
    toolbar.update = (range) => { originalUpdate(range); refreshToolbar(); };
    for (const name of INLINE) {
      toolbar.addHandler(name, (value) => {
        flush();
        const range = quill.getSelection(true);
        if (!range) return;
        if (range.length > 0) { quill.format(name, value, 'user'); return; }
        // cursor sem seleção: guarda como pendente (sem tocar no DOM)
        if (anchor !== range.index) pending = {};
        const current = quill.getFormat(range)[name] || false;
        if ((value || false) === current) delete pending[name];
        else pending[name] = value || false;
        anchor = range.index;
        refreshToolbar();
      });
    }
  }

  // Teclado físico (sem composição): pode formatar na hora. Teclados virtuais mandam keyCode 229.
  let directTyping = false;
  root.addEventListener('keydown', (e) => {
    directTyping = e.key?.length === 1 && e.keyCode !== 229 && !e.isComposing;
  }, true);
  root.addEventListener('compositionstart', () => { directTyping = false; });

  quill.on('text-change', (delta, _old, source) => {
    // reposiciona os trechos pendentes conforme o documento muda
    if (segments.length) {
      segments = segments.map((s) => {
        const start = delta.transformPosition(s.index, true);
        const end = delta.transformPosition(s.index + s.length, true);
        return { ...s, index: start, length: Math.max(0, end - start) };
      }).filter((s) => s.length > 0);
    }
    if (anchor !== null) anchor = delta.transformPosition(anchor);
    if (source !== 'user' || !hasPending()) return;

    let index = 0;
    let wordEnded = false;
    for (const op of delta.ops) {
      if (typeof op.retain === 'number') {
        index += op.retain;
      } else if (typeof op.insert === 'string') {
        const text = op.insert;
        if (text.replace(/\n/g, '') && !op.attributes?.link) {
          const last = segments[segments.length - 1];
          if (last && last.index + last.length === index && JSON.stringify(last.formats) === JSON.stringify(pending)) last.length += text.length;
          else segments.push({ index, length: text.length, formats: { ...pending } });
        }
        if (WORD_END.test(text)) wordEnded = true;
        index += text.length;
        anchor = index;
      } else if (op.insert) {
        index += 1;
        anchor = index;
      }
    }
    if (wordEnded || directTyping) setTimeout(flush, 0);
    directTyping = false;
  });

  // Cursor movido para outro lugar: aplica o que foi digitado e descarta os pendentes.
  quill.on('selection-change', (range, _old, source) => {
    if (source !== 'user' || (!hasPending() && !segments.length)) return;
    setTimeout(() => {
      const now = quill.getSelection();
      if (!now) return; // perdeu o foco (ex.: tocou na barra): mantém
      if (now.length || (anchor !== null && now.index !== anchor)) clear();
    }, 0);
  });

  // Enter: aplica o que foi digitado e mantém os formatos ativos na nova linha.
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || !quill.isEnabled()) return;
    flush();
    const range = quill.getSelection();
    if (!range) return;
    const fmt = effective(range);
    pending = Object.fromEntries(INLINE.filter((k) => k in pending || (fmt[k] && !Array.isArray(fmt[k]))).map((k) => [k, fmt[k] || false]));
    anchor = range.index + 1;
  }, true);
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter') setTimeout(refreshToolbar, 0); });

  // Saiu do editor (inclusive tocar na barra): a palavra foi confirmada, pode formatar.
  root.addEventListener('blur', () => setTimeout(flush, 0));

  return { flush, clear };
}
