<template>
  <f7-page name="note" class="note-page" :style="{ '--note-bg': bg }" data-testid="page-note"
    @page:beforeout="onBeforeOut">
    <f7-navbar :sliding="false" class="note-navbar">
      <f7-nav-left>
        <f7-link back icon-md="material:arrow_back" data-testid="note-back" aria-label="Voltar" />
      </f7-nav-left>
      <f7-nav-title>{{ navTitle }}</f7-nav-title>
      <f7-nav-right v-if="note">
        <f7-link v-if="canEdit" icon-md="material:tune" data-testid="note-settings" aria-label="Configurações da nota" @click="openSettings" />
      </f7-nav-right>
    </f7-navbar>

    <div v-if="error" class="empty-state" data-testid="note-error">
      <i class="material-icons">cloud_off</i>
      <h3>Não foi possível abrir</h3>
      <p>{{ error }}</p>
    </div>

    <div v-else-if="note" class="note-sheet">
      <div v-if="!canEdit" class="readonly-banner" data-testid="readonly-banner">
        <i class="material-icons">visibility</i>
        Somente leitura · nota de <a href="#" @click.prevent="openOwner">{{ note.owner_name }}</a>
      </div>

      <textarea v-if="canEdit" ref="titleEl" v-model="title" class="note-title-input" rows="1" maxlength="200"
        placeholder="Título" aria-label="Título" data-testid="note-title" @input="autoGrow" />
      <h1 v-else class="note-title-view" data-testid="note-title-view">{{ note.title || 'Sem título' }}</h1>

      <div class="note-meta-line">
        <span><i class="material-icons">{{ note.visibility === 'public' ? 'public' : 'lock' }}</i>{{ note.visibility === 'public' ? 'Pública' : 'Privada' }}</span>
        <span v-if="note.shared_with?.length && canEdit"><i class="material-icons">group</i>{{ note.shared_with.length }}</span>
        <span>{{ updatedLabel }}</span>
        <span v-if="canEdit" class="save-state" data-testid="save-state">{{ saveState }}</span>
      </div>

      <div class="editor-shell" :class="{ readonly: !canEdit }">
        <div ref="editorEl" class="note-editor" data-testid="note-editor" />
      </div>
    </div>

    <!-- Tela 4: configurações da nota -->
    <f7-popup class="note-settings-popup" :opened="settingsOpen" swipe-to-close data-testid="note-settings-popup" @popup:closed="settingsOpen = false">
      <f7-page>
        <f7-navbar title="Configurações da nota">
          <f7-nav-right>
            <f7-link popup-close icon-md="material:close" aria-label="Fechar" />
          </f7-nav-right>
        </f7-navbar>
        <div v-if="draft" class="settings-body">
          <div class="settings-section">
            <div class="section-label">Cor</div>
            <div class="color-row">
              <button v-for="c in NOTE_COLORS" :key="c.id" type="button" class="swatch" :class="{ active: draft.color === c.id }"
                :style="{ background: c.bg }" :aria-label="c.label" :data-testid="`color-${c.id}`" @click="draft.color = c.id">
                <i v-if="draft.color === c.id" class="material-icons">check</i>
              </button>
            </div>
          </div>

          <div class="settings-section">
            <div class="section-label">Quem pode ver</div>
            <label class="toggle-row">
              <span>
                <strong>Nota pública</strong>
                <small>Aparece no seu perfil para qualquer usuário.</small>
              </span>
              <input v-model="draft.isPublic" type="checkbox" class="switch" data-testid="toggle-public">
            </label>
          </div>

          <div class="settings-section">
            <div class="section-label">Compartilhar com amigos <small>(somente leitura)</small></div>
            <div v-if="!friendList.length" class="hint">
              Você ainda não tem amigos. Adicione na aba <strong>Amigos</strong>.
            </div>
            <label v-for="f in friendList" :key="f.id" class="friend-check" :data-testid="`share-${f.email}`">
              <avatar :id="f.id" :name="f.name" :size="36" />
              <span class="who"><strong>{{ f.name }}</strong><small>{{ f.email }}</small></span>
              <input v-model="draft.shareIds" type="checkbox" :value="f.id" class="check">
            </label>
          </div>

          <button type="button" class="primary-btn" data-testid="settings-save" @click="saveSettings">Salvar</button>

          <div class="settings-section danger-zone">
            <button type="button" class="ghost-btn danger" data-testid="note-delete" @click="remove"><i class="material-icons">delete</i> Excluir nota</button>
          </div>
        </div>
      </f7-page>
    </f7-popup>
  </f7-page>
</template>

<script>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { f7 } from 'framework7-vue';
import { store } from '../js/store.js';
import { friends, notes } from '../js/db/repo.js';
import { loadNote, saveNote, discardIfEmpty, deleteNote, setNoteShares, addImage } from '../js/actions.js';
import { createEditor, setEditorHtml, getEditorHtml, setImageNote, flushPendingFormats } from '../js/editor/quill-setup.js';
import { sanitizeNoteHtml } from '../js/html.js';
import { takePicture, pickImageFromFile, alert, confirm, toast, isOnline } from '../js/platform.js';
import { NOTE_COLORS, noteBg, relativeDate, debounce } from '../js/util.js';
import Avatar from '../components/avatar.vue';

export default {
  components: { Avatar },
  props: { f7router: Object, id: String },
  setup(props) {
    const note = ref(null);
    const error = ref('');
    const title = ref('');
    const titleEl = ref(null);
    const editorEl = ref(null);
    const saveState = ref('');
    const settingsOpen = ref(false);
    const draft = ref(null);
    const friendList = ref([]);
    let quill = null;
    let dirtyLocal = false;
    let leaving = false;

    const canEdit = computed(() => note.value && note.value.owner_id === store.user?.id);
    const bg = computed(() => noteBg(note.value?.color));
    const navTitle = computed(() => (!note.value ? '' : canEdit.value ? '' : note.value.origin === 'shared' ? 'Compartilhada' : 'Nota pública'));
    const updatedLabel = computed(() => (note.value ? `Editada ${relativeDate(note.value.updated_at)}` : ''));

    function autoGrow() {
      const el = titleEl.value;
      if (!el) return;
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    }

    async function persist() {
      if (!canEdit.value || !quill || !dirtyLocal) return;
      dirtyLocal = false;
      saveState.value = 'Salvando…';
      note.value = await saveNote(note.value.id, { title: title.value, content_html: getEditorHtml(quill) });
      saveState.value = note.value.dirty ? 'Salvo no aparelho' : 'Sincronizado';
    }
    const persistSoon = debounce(persist, 500);
    const markDirty = () => { dirtyLocal = true; saveState.value = 'Editando…'; persistSoon(); };

    watch(title, (v, old) => { if (old !== undefined && note.value && v !== note.value.title) markDirty(); });
    // Atualiza o indicador quando a sincronização termina.
    watch(() => store.dataVersion, async () => {
      if (!note.value || dirtyLocal) return;
      const fresh = await notes.get(note.value.id);
      if (!fresh) return;
      if (canEdit.value) {
        note.value = { ...note.value, dirty: fresh.dirty, shared_with: fresh.shared_with, visibility: fresh.visibility, color: fresh.color };
        saveState.value = fresh.dirty ? 'Salvo no aparelho' : 'Sincronizado';
      } else if (fresh.updated_at !== note.value.updated_at) {
        note.value = fresh;
        setEditorHtml(quill, sanitizeNoteHtml(fresh.content_html));
      }
    });

    /* ---------- Imagens ---------- */
    async function insertImage(img, range) {
      if (!img) return;
      const attId = await addImage(note.value.id, img);
      const index = range ? range.index : quill.getLength();
      quill.insertEmbed(index, 'image', attId, 'user');
      quill.insertText(index + 1, '\n', 'user');
      quill.setSelection(index + 2, 0, 'silent');
    }

    function onImage() {
      const range = quill.getSelection() || { index: quill.getLength() - 1 };
      const pick = (source) => takePicture(source).then((img) => insertImage(img, range)).catch((e) => alert(e.message, 'Imagem'));
      f7.actions.create({
        buttons: [
          [
            { text: 'Inserir foto na nota', label: true },
            { text: 'Tirar foto', icon: '<i class="material-icons">photo_camera</i>', onClick: () => pick('camera') },
            { text: 'Escolher da galeria', icon: '<i class="material-icons">photo_library</i>', onClick: () => pick('gallery') },
          ],
          [{ text: 'Cancelar', color: 'red' }],
        ],
      }).open();
    }

    async function onFiles(files) {
      const range = quill.getSelection() || { index: quill.getLength() - 1 };
      for (const file of files) {
        if (!file.type.startsWith('image/')) continue;
        // eslint-disable-next-line no-await-in-loop
        await insertImage(await pickImageFromFile(file), range);
      }
    }

    /* ---------- Carregamento ---------- */
    onMounted(async () => {
      try {
        const n = await loadNote(props.id);
        note.value = n;
        title.value = n.title;
        saveState.value = n.dirty ? 'Salvo no aparelho' : n.synced_at ? 'Sincronizado' : '';
        await nextTick();
        setImageNote(n.id);
        quill = createEditor(editorEl.value, {
          readOnly: !canEdit.value,
          onImage,
          onFiles,
          placeholder: canEdit.value ? 'Comece a escrever…' : '',
        });
        setEditorHtml(quill, sanitizeNoteHtml(n.content_html));
        quill.on('text-change', (_d, _o, source) => { if (source === 'user') markDirty(); });
        autoGrow();
        if (canEdit.value && !n.title && !n.content_text) titleEl.value?.focus();
      } catch (err) {
        error.value = err.message;
      }
    });

    async function flushAndCleanup() {
      if (leaving) return;
      leaving = true;
      persistSoon.cancel();
      flushPendingFormats(quill);
      await persist();
      if (note.value && canEdit.value) await discardIfEmpty(note.value.id);
    }

    function onBeforeOut() { flushAndCleanup(); }
    onBeforeUnmount(() => { flushAndCleanup(); });

    /* ---------- Configurações (Tela 4) ---------- */
    async function openSettings() {
      await persist();
      friendList.value = await friends.list();
      draft.value = {
        color: note.value.color,
        isPublic: note.value.visibility === 'public',
        shareIds: (note.value.shared_with || []).map((u) => u.id),
      };
      settingsOpen.value = true;
    }

    async function saveSettings() {
      const n = note.value;
      const d = draft.value;
      const visibility = d.isPublic ? 'public' : 'private';
      if (d.color !== n.color || visibility !== n.visibility) {
        note.value = await saveNote(n.id, { color: d.color, visibility });
      }
      const before = (n.shared_with || []).map((u) => u.id).sort().join();
      if ([...d.shareIds].sort().join() !== before) {
        await setNoteShares(n.id, d.shareIds);
        note.value = { ...note.value, shared_with: friendList.value.filter((f) => d.shareIds.includes(f.id)) };
      }
      settingsOpen.value = false;
      if (!isOnline()) {
        await alert('Você está sem conexão. As alterações foram salvas no aparelho e serão enviadas quando a internet voltar.', 'Sem conexão');
      } else {
        toast('Configurações salvas');
      }
    }

    async function remove() {
      const ok = await confirm('Esta nota será excluída de todos os seus aparelhos e de quem a recebeu.', 'Excluir nota', { ok: 'Excluir' });
      if (!ok) return;
      leaving = true;
      persistSoon.cancel();
      settingsOpen.value = false;
      await deleteNote(note.value.id);
      toast('Nota excluída');
      props.f7router.back();
    }

    function openOwner() {
      props.f7router.navigate(`/user/${note.value.owner_id}/`);
    }

    return {
      store, note, error, title, titleEl, editorEl, saveState, canEdit, bg, navTitle, updatedLabel, autoGrow,
      settingsOpen, draft, friendList, NOTE_COLORS, openSettings, saveSettings, remove, openOwner,
      onBeforeOut,
    };
  },
};
</script>
