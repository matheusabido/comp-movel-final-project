<template>
  <f7-page name="profile" data-testid="page-profile" @page:afterin="load">
    <f7-navbar :sliding="false" class="app-header">
      <f7-nav-left>
        <f7-link v-if="!isSelf" back icon-md="material:arrow_back" aria-label="Voltar" />
        <h1 class="app-title" :class="{ small: !isSelf }">{{ isSelf ? 'Perfil' : user?.name || 'Perfil' }}</h1>
      </f7-nav-left>
    </f7-navbar>

    <offline-banner />

    <div v-if="error && !user" class="empty-state" data-testid="profile-error">
      <i class="material-icons">person_off</i>
      <h3>Perfil indisponível</h3>
      <p>{{ error }}</p>
    </div>

    <template v-else-if="user">
      <div class="profile-card">
        <avatar :id="user.id" :name="user.name" :size="76" />
        <h2 data-testid="profile-name">{{ user.name }}</h2>
        <p class="muted" data-testid="profile-email">{{ user.email }}</p>
        <p v-if="user.created_at" class="muted small">Membro desde {{ formatDate(user.created_at) }}</p>
        <template v-if="!isSelf">
          <button v-if="!isFriend" type="button" class="primary-btn compact" data-testid="profile-add-friend" @click="add">
            <i class="material-icons">person_add</i> Adicionar amigo
          </button>
          <span v-else class="chip-ok" data-testid="profile-is-friend"><i class="material-icons">check</i> Vocês são amigos</span>
        </template>
      </div>

      <div v-if="isSelf" class="sync-card" data-testid="sync-card">
        <div class="sync-row">
          <i class="material-icons" :class="store.online ? 'ok' : 'off'">{{ store.online ? 'wifi' : 'wifi_off' }}</i>
          <span>
            <strong>{{ store.online ? 'Online' : 'Offline' }}</strong>
            <small>{{ connection }}</small>
          </span>
        </div>
        <div class="sync-row">
          <i class="material-icons">{{ store.pending ? 'cloud_upload' : 'cloud_done' }}</i>
          <span>
            <strong data-testid="pending-count">{{ store.pending ? `${store.pending} ação(ões) pendente(s)` : 'Tudo sincronizado' }}</strong>
            <small>{{ store.lastSyncAt ? `Última sincronização ${relativeDate(store.lastSyncAt)}` : 'Ainda não sincronizado' }}<template v-if="store.lastSyncError"> · {{ store.lastSyncError }}</template></small>
          </span>
        </div>
        <button type="button" class="card-action" :disabled="!store.online || store.syncing" data-testid="sync-now" @click="sync">
          <i class="material-icons" :class="{ spin: store.syncing }">sync</i>
          <span>Sincronizar agora</span>
        </button>
        <button type="button" class="card-action" data-testid="about-open" @click="aboutOpen = true">
          <i class="material-icons">info</i>
          <span>Sobre o app<small>Como funciona e plugins usados</small></span>
          <i class="material-icons chevron">chevron_right</i>
        </button>
        <button type="button" class="card-action danger" data-testid="logout" @click="doLogout">
          <i class="material-icons">logout</i>
          <span>Sair da conta</span>
        </button>
      </div>

      <div class="section-label padded">Notas públicas <span class="count">{{ publicNotes.length }}</span></div>
      <div v-if="publicNotes.length" class="notes-grid" data-testid="public-notes">
        <note-card v-for="n in publicNotes" :key="n.id" :note="n" @open="openNote" />
      </div>
      <div v-else class="empty-state small" data-testid="public-empty">
        <i class="material-icons">public_off</i>
        <p>{{ isSelf ? 'Suas notas são privadas por padrão. Torne uma nota pública nas configurações dela.' : 'Nenhuma nota pública ainda.' }}</p>
      </div>

    </template>
    <about-popup :opened="aboutOpen" @closed="aboutOpen = false" />
  </f7-page>
</template>

<script>
import { ref, computed, watch } from 'vue';
import { store } from '../js/store.js';
import { notes, friends } from '../js/db/repo.js';
import { api, NetworkError } from '../js/api.js';
import { addFriend } from '../js/actions.js';
import { logout } from '../js/session.js';
import { syncNow } from '../js/sync.js';
import { connectionType, toast } from '../js/platform.js';
import { formatDate, relativeDate } from '../js/util.js';
import Avatar from '../components/avatar.vue';
import NoteCard from '../components/note-card.vue';
import OfflineBanner from '../components/offline-banner.vue';
import AboutPopup from '../components/about-popup.vue';

export default {
  components: { Avatar, NoteCard, OfflineBanner, AboutPopup },
  props: { f7router: Object, userId: String },
  setup(props) {
    const isSelf = computed(() => !props.userId || props.userId === store.user?.id);
    const user = ref(null);
    const publicNotes = ref([]);
    const isFriend = ref(false);
    const error = ref('');
    const aboutOpen = ref(false);

    async function load() {
      if (!store.user) return;
      error.value = '';
      if (isSelf.value) {
        user.value = store.user;
        publicNotes.value = (await notes.listOwn(store.user.id)).filter((n) => n.visibility === 'public');
        return;
      }
      // Outro usuário: dados locais primeiro (amigo em cache), depois o servidor.
      const cached = await friends.get(props.userId);
      isFriend.value = Boolean(cached);
      if (cached && !user.value) user.value = cached;
      if (!user.value || !publicNotes.value.length) publicNotes.value = await notes.listPublicOf(props.userId);
      if (!store.online) {
        if (!user.value) error.value = 'Conecte-se à internet para ver este perfil.';
        return;
      }
      try {
        const res = await api.getUser(props.userId);
        user.value = res.user;
        publicNotes.value = res.notes;
        isFriend.value = res.is_friend || Boolean(await friends.get(props.userId));
      } catch (err) {
        if (!user.value) error.value = err instanceof NetworkError ? 'Conecte-se à internet para ver este perfil.' : err.message;
      }
    }
    watch(() => store.dataVersion, load);
    load();

    async function add() {
      await addFriend(user.value);
      isFriend.value = true;
      toast(`${user.value.name} adicionado(a)`);
    }

    const connection = computed(() => {
      const t = store.online ? connectionType() : 'none'; // depende de store.online para atualizar
      return { wifi: 'Wi-Fi', '4g': 'Dados móveis 4G', '5g': 'Dados móveis 5G', '3g': 'Dados móveis 3G', cellular: 'Dados móveis', ethernet: 'Cabo', none: 'Sem conexão', online: 'Conectado' }[t] || t;
    });

    const openNote = (n) => props.f7router.navigate(`/note/${n.id}/`);
    const sync = () => syncNow();
    const doLogout = () => logout();

    return { store, aboutOpen, isSelf, user, publicNotes, isFriend, error, add, connection, openNote, sync, doLogout, formatDate, relativeDate, load };
  },
};
</script>
