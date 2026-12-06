// Formatação no cursor (sem seleção), segura com teclados Android.
//
// Por padrão, ligar negrito sem selecionar texto faz o Quill criar um "cursor formatado" (span.ql-cursor)
// que ele reorganiza no DOM enquanto se digita. Teclados Android compõem a palavra (texto sublinhado)
// dentro dele e, quando o Quill mexe nesse trecho, o teclado reinsere a palavra -> texto duplicado.
//
// Aqui, ao ligar/desligar um formato sem seleção, é inserido no cursor um caractere invisível
// (espaço de largura zero) já com o formato, e o cursor fica logo depois dele. O teclado começa a
// palavra dentro desse trecho formatado, então o texto sai formatado desde a primeira letra, sem o
// Quill reorganizar nada durante a composição. O marcador é removido quando a palavra termina
// (espaço/pontuação), quando o cursor sai dali ou ao salvar.
const INLINE = ['bold', 'italic', 'underline', 'strike', 'color', 'font'];
const WORD_END = /[\s.,;:!?()[\]{}"'…«»—–-]/;
export const MARK = '\u200B';

export function installPendingFormats(quill) {
  const root = quill.root;
  let marker = null; // índice do caractere invisível formatado
  let typedEnd = null; // posição do cursor ao fim do que foi digitado depois do marcador
  let markerId = 0; // muda a cada marcador novo: remoções agendadas valem só para o marcador que as agendou
  const toolbar = quill.getModule('toolbar');

  // Durante a composição do teclado o Quill não atualiza o modelo do documento (acumula as mudanças
  // do DOM e aplica no fim da palavra). Nesse intervalo:
  //  - a barra calcularia os botões ativos com dados velhos: ela fica como estava;
  //  - mexer no documento faria o Quill redesenhar o trecho a partir do modelo velho, apagando a
  //    palavra em composição: a remoção do marcador espera a composição terminar.
  const isComposing = () => Boolean(quill.composition?.isComposing);
  quill.on('composition-end', () => setTimeout(() => toolbar?.update(quill.getSelection()), 0));

  const markerValid = () => marker !== null && marker < quill.getLength() - 1 && quill.getText(marker, 1) === MARK;
  const inlineFormats = (fmt) => Object.fromEntries(INLINE.filter((k) => fmt[k] && !Array.isArray(fmt[k])).map((k) => [k, fmt[k]]));

  /** Formatos de quem digita no índice: os do caractere anterior (no início da linha, os do seguinte). */
  function formatsAt(index) {
    if (index > 0 && quill.getText(index - 1, 1) !== '\n') return inlineFormats(quill.getFormat(index - 1, 1));
    if (quill.getText(index, 1) !== '\n') return inlineFormats(quill.getFormat(index, 1));
    return {};
  }

  if (toolbar) {
    // Com o cursor sem seleção, a barra mostra os formatos de quem digita ali (caractere anterior);
    // o padrão do Quill às vezes mostra os do caractere seguinte.
    const originalUpdate = toolbar.update.bind(toolbar);
    toolbar.update = (range) => {
      if (isComposing()) return;
      if (range && range.length === 0 && range.index > 0 && quill.getText(range.index - 1, 1) !== '\n') {
        originalUpdate({ index: range.index - 1, length: 1 });
      } else {
        originalUpdate(range);
      }
    };
  }

  // Marcadores já encerrados que ainda não puderam ser apagados (composição em andamento).
  let stale = [];
  let waitingComposition = false;

  function removeStale() {
    if (!stale.length) return;
    if (isComposing()) {
      if (!waitingComposition) {
        waitingComposition = true;
        quill.once('composition-end', () => { waitingComposition = false; setTimeout(removeStale, 0); });
      }
      return;
    }
    const list = stale.sort((a, b) => b - a); // do fim para o início: os índices seguem válidos
    stale = [];
    for (const i of list) {
      if (i < quill.getLength() - 1 && quill.getText(i, 1) === MARK) quill.deleteText(i, 1, 'api'); // o Quill ajusta o cursor
    }
  }

  /** Encerra o marcador (o texto digitado depois dele mantém a formatação). `id`: só se ainda for o atual. */
  function flush(id = markerId) {
    if (marker === null || id !== markerId) return;
    stale.push(marker);
    marker = null;
    typedEnd = null;
    removeStale();
  }

  // A barra do Quill, depois de chamar o formato, se atualiza com a posição do cursor de antes
  // (sem o marcador); por isso a atualização é refeita logo em seguida.
  function refreshToolbar() {
    setTimeout(() => toolbar?.update(quill.getSelection()), 0);
  }

  /** Insere o marcador com os formatos e põe o cursor logo depois dele. */
  function placeMarker(index, formats) {
    // Todos os formatos explícitos: inserido colado num trecho vizinho, o marcador herdaria os dele.
    const all = Object.fromEntries(INLINE.map((k) => [k, formats[k] || false]));
    quill.insertText(index, MARK, all, 'api');
    marker = index;
    typedEnd = index + 1;
    markerId += 1;
    quill.setSelection(index + 1, 0, 'api');
    refreshToolbar();
  }

  // Toda formatação inline com o cursor sem seleção (barra, atalhos de teclado) passa pelo marcador.
  const originalFormat = quill.format.bind(quill);
  quill.format = (name, value, source = 'api') => {
    if (!INLINE.includes(name)) return originalFormat(name, value, source);
    const range = quill.getSelection(true);
    if (!range || range.length > 0) return originalFormat(name, value, source);

    // Cursor logo depois do marcador e nada digitado: só troca o formato do marcador.
    if (markerValid() && range.index === marker + 1) {
      quill.formatText(marker, 1, name, value || false, 'api');
      quill.setSelection(marker + 1, 0, 'silent');
      refreshToolbar();
      return undefined;
    }
    flush();
    const index = quill.getSelection(true).index;
    placeMarker(index, { ...formatsAt(index), [name]: value || false });
    return undefined;
  };

  // Teclado físico (sem composição): o marcador pode sair assim que algo é digitado.
  // Teclados virtuais mandam keyCode 229.
  let directTyping = false;
  root.addEventListener('keydown', (e) => {
    directTyping = e.key?.length === 1 && e.keyCode !== 229 && !e.isComposing;
  }, true);
  root.addEventListener('compositionstart', () => { directTyping = false; });

  quill.on('text-change', (delta, _old, source) => {
    if (stale.length) stale = stale.map((i) => delta.transformPosition(i));
    if (marker === null) return;
    marker = delta.transformPosition(marker);
    if (typedEnd !== null) typedEnd = delta.transformPosition(typedEnd);
    if (!markerValid()) { marker = null; typedEnd = null; return; } // apagado (ex.: backspace)
    if (source !== 'user') return;

    let index = 0;
    let wordEnded = false;
    let typed = false;
    for (const op of delta.ops) {
      if (typeof op.retain === 'number') {
        index += op.retain;
      } else if (op.insert !== undefined) {
        const len = typeof op.insert === 'string' ? op.insert.length : 1;
        if (index > marker) {
          typed = true;
          if (typeof op.insert === 'string' && WORD_END.test(op.insert)) wordEnded = true;
          typedEnd = index + len;
        }
        index += len;
      }
    }
    if (typed && (wordEnded || directTyping)) {
      const id = markerId;
      setTimeout(() => flush(id), 0);
    }
    directTyping = false;
  });

  // Cursor movido para fora do trecho digitado: remove o marcador.
  quill.on('selection-change', (range, _old, source) => {
    if (source !== 'user' || marker === null) return;
    const id = markerId;
    setTimeout(() => {
      if (marker === null || id !== markerId) return;
      const now = quill.getSelection();
      if (!now) return; // perdeu o foco (ex.: tocou na barra): mantém
      if (now.length || now.index <= marker || now.index > (typedEnd ?? marker + 1)) flush(id);
    }, 0);
  });

  // Enter: o Quill não leva negrito/itálico/cor para a linha nova; leva aqui, pelo marcador.
  let carry = null;
  root.addEventListener('keydown', (e) => {
    carry = null;
    if (e.key !== 'Enter' || e.shiftKey || !quill.isEnabled()) return;
    const range = quill.getSelection();
    if (!range) return;
    carry = formatsAt(range.index);
  }, true);
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !carry) return;
    const formats = carry;
    carry = null;
    flush();
    const range = quill.getSelection();
    if (!range || range.length || !Object.keys(formats).length) return;
    // a linha nova já tem esses formatos (texto depois do cursor foi junto)? então não precisa
    const here = inlineFormats(quill.getFormat(range.index, 1));
    if (quill.getText(range.index, 1) !== '\n' && JSON.stringify(here) === JSON.stringify(formats)) return;
    placeMarker(range.index, formats);
  });

  // Sair do editor (inclusive tocar na barra) mantém o marcador: ao salvar, flush() remove,
  // e getEditorHtml() nunca grava o caractere invisível.
  return { flush, clear: flush };
}
