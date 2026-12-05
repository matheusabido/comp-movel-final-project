<template>
  <f7-page name="home" ptr :ptr-mousewheel="true" data-testid="page-home" @ptr:refresh="refresh" @page:afterin="load">
    <f7-navbar :sliding="false" class="app-header">
      <f7-nav-left>
        <h1 class="app-title">Notas</h1>
        <button type="button" class="sync-pill" :class="syncState" data-testid="sync-status" :aria-label="syncLabel" :title="syncLabel" @click="refresh()">
          <i class="material-icons" :class="{ spin: store.syncing }">{{ syncIcon }}</i>
          <span v-if="store.pending" class="sync-count">{{ store.pending }}</span>
        </button>
      </f7-nav-left>
    </f7-navbar>

    <offline-banner />

    <div class="search-wrap">
      <i class="material-icons">search</i>
      <input v-model="query" type="search" placeholder="Pesquisar notas" aria-label="Pesquisar notas" data-testid="search-notes">
      <button v-if="query" type="button" class="clear" aria-label="Limpar busca" @click="query = ''"><i class="material-icons">close</i></button>
    </div>

    <div v-if="!query && recent.length" class="recent">
      <div class="section-label">Abertas recentemente</div>
      <div class="recent-strip" data-testid="recent-strip">
        <button v-for="n in recent" :key="n.id" type="button" class="recent-chip" :style="{ background: noteBg(n.color) }" @click="open(n)">
          <i class="material-icons">{{ n.origin === 'own' ? 'description' : 'person' }}</i>
          <span>{{ n.title || 'Sem título' }}</span>
        </button>
      </div>
    </div>

    <div class="tabs-switch" role="tablist">
      <button type="button" role="tab" :class="{ active: tab === 'mine' }" data-testid="tab-mine" @click="tab = 'mine'">
        Minhas <span class="count">{{ mine.length }}</span>
      </button>
      <button type="button" role="tab" :class="{ active: tab === 'shared' }" data-testid="tab-shared" @click="tab = 'shared'">
        Compartilhadas <span class="count">{{ shared.length }}</span>
      </button>
    </div>

    <div v-if="visible.length" class="notes-grid" data-testid="notes-grid">
      <note-card v-for="n in visible" :key="n.id" :note="n" :show-owner="tab === 'shared'" @open="open" />
    </div>
    <div v-else class="empty-state" data-testid="empty-state">
      <i class="material-icons">{{ query ? 'search_off' : tab === 'mine' ? 'edit_note' : 'mark_email_unread' }}</i>
      <h3>{{ emptyTitle }}</h3>
      <p>{{ emptyText }}</p>
    </div>

    <f7-fab v-if="tab === 'mine'" slot="fixed" position="right-bottom" data-testid="new-note" @click="newNote">
      <i class="material-icons">add</i>
    </f7-fab>
  </f7-page>
</template>

<script>
import { ref, computed, watch } from 'vue';
import { f7 } from 'framework7-vue';
import { store } from '../js/store.js';
import { notes } from '../js/db/repo.js';
import { createNote } from '../js/actions.js';
import { syncNow } from '../js/sync.js';
import { noteBg, debounce } from '../js/util.js';
import NoteCard from '../components/note-card.vue';
import OfflineBanner from '../components/offline-banner.vue';

export default {
  components: { NoteCard, OfflineBanner },
  props: { f7router: Object },
  setup(props) {
    const tab = ref('mine');
    const query = ref('');
    const mine = ref([]);
    const shared = ref([]);
    const recent = ref([]);

    async function load() {
      if (!store.user) return;
      const q = query.value.trim();
      [mine.value, shared.value, recent.value] = await Promise.all([
        notes.listOwn(store.user.id, q), notes.listShared(q), notes.listRecent(5),
      ]);
    }
    const debouncedLoad = debounce(load, 150);
    watch(query, debouncedLoad);
    watch(() => store.dataVersion, load);
    load();

    const visible = computed(() => (tab.value === 'mine' ? mine.value : shared.value));

    async function refresh(done) {
      await syncNow();
      await load();
      if (typeof done === 'function') done();
      else f7.ptr.done();
    }

    // Trava contra toque duplo: só uma nota por vez.
    let creating = false;
    async function newNote() {
      if (creating) return;
      creating = true;
      try {
        const n = await createNote();
        props.f7router.navigate(`/note/${n.id}/`);
      } finally {
        setTimeout(() => { creating = false; }, 600);
      }
    }

    const open = (n) => props.f7router.navigate(`/note/${n.id}/`);

    const syncState = computed(() => (!store.online ? 'offline' : store.lastSyncError ? 'error' : store.pending ? 'pending' : 'ok'));
    const syncIcon = computed(() => ({ offline: 'cloud_off', error: 'sync_problem', pending: 'cloud_upload', ok: 'cloud_done' }[syncState.value]));
    const syncLabel = computed(() => ({
      offline: 'Offline', error: `Erro ao sincronizar: ${store.lastSyncError}`, pending: `${store.pending} alterações pendentes`, ok: 'Sincronizado',
    }[syncState.value]));

    const emptyTitle = computed(() => (query.value ? 'Nada encontrado' : tab.value === 'mine' ? 'Nenhuma nota ainda' : 'Nada compartilhado'));
    const emptyText = computed(() => (query.value ? `Nenhuma nota contém “${query.value}”.`
      : tab.value === 'mine' ? 'Toque no + para criar sua primeira nota.' : 'Quando um amigo compartilhar uma nota com você, ela aparece aqui.'));

    return { store, tab, query, mine, shared, recent, visible, load, refresh, newNote, open, noteBg, syncState, syncIcon, syncLabel, emptyTitle, emptyText };
  },
};
</script>
