<template>
  <f7-page name="friends" data-testid="page-friends" @page:afterin="load">
    <f7-navbar :sliding="false" class="app-header">
      <f7-nav-left><h1 class="app-title">Amigos</h1></f7-nav-left>
    </f7-navbar>

    <offline-banner />

    <div class="search-wrap">
      <i class="material-icons">person_search</i>
      <input v-model="query" type="search" inputmode="email" autocapitalize="off" placeholder="Buscar pessoas por e-mail"
        aria-label="Buscar pessoas por e-mail" data-testid="search-users">
      <button v-if="query" type="button" class="clear" aria-label="Limpar busca" @click="query = ''"><i class="material-icons">close</i></button>
    </div>

    <template v-if="query.trim().length >= 2">
      <div class="section-label padded">Resultados</div>
      <div v-if="!store.online" class="hint padded" data-testid="search-offline">Conecte-se à internet para buscar novas pessoas.</div>
      <div v-else-if="searching" class="hint padded">Buscando…</div>
      <div v-else-if="searchError" class="hint padded">{{ searchError }}</div>
      <div v-else-if="!results.length" class="hint padded" data-testid="search-empty">Ninguém encontrado com esse e-mail.</div>
      <ul v-else class="people-list" data-testid="search-results">
        <li v-for="u in results" :key="u.id" class="person" :data-testid="`result-${u.email}`">
          <a href="#" class="person-main" @click.prevent="openProfile(u)">
            <avatar :id="u.id" :name="u.name" />
            <span class="who"><strong>{{ u.name }}</strong><small>{{ u.email }}</small></span>
          </a>
          <span v-if="isFriend(u)" class="chip-ok"><i class="material-icons">check</i> Amigo</span>
          <button v-else type="button" class="small-btn" data-testid="add-friend" @click="add(u)">
            <i class="material-icons">person_add</i> Adicionar
          </button>
        </li>
      </ul>
    </template>

    <div class="section-label padded">Seus amigos <span class="count">{{ list.length }}</span></div>
    <ul v-if="list.length" class="people-list" data-testid="friends-list">
      <li v-for="f in list" :key="f.id" class="person" :data-testid="`friend-${f.email}`">
        <a href="#" class="person-main" @click.prevent="openProfile(f)">
          <avatar :id="f.id" :name="f.name" />
          <span class="who">
            <strong>{{ f.name }}</strong>
            <small>{{ f.email }}<template v-if="f.pending"> · sincronizando</template></small>
          </span>
        </a>
        <button type="button" class="icon-btn" :aria-label="`Remover ${f.name}`" data-testid="remove-friend" @click="remove(f)">
          <i class="material-icons">person_remove</i>
        </button>
      </li>
    </ul>
    <div v-else class="empty-state small" data-testid="friends-empty">
      <i class="material-icons">group_add</i>
      <h3>Nenhum amigo ainda</h3>
      <p>Busque pelo e-mail de alguém para adicionar. Não precisa de confirmação.</p>
    </div>
  </f7-page>
</template>

<script>
import { ref, watch } from 'vue';
import { store } from '../js/store.js';
import { friends } from '../js/db/repo.js';
import { api } from '../js/api.js';
import { addFriend, removeFriend } from '../js/actions.js';
import { confirm, toast } from '../js/platform.js';
import { debounce } from '../js/util.js';
import Avatar from '../components/avatar.vue';
import OfflineBanner from '../components/offline-banner.vue';

export default {
  components: { Avatar, OfflineBanner },
  props: { f7router: Object },
  setup(props) {
    const query = ref('');
    const results = ref([]);
    const searching = ref(false);
    const searchError = ref('');
    const list = ref([]);

    async function load() { list.value = await friends.list(); }
    watch(() => store.dataVersion, load);
    load();

    let seq = 0;
    const search = debounce(async () => {
      const q = query.value.trim();
      if (q.length < 2 || !store.online) { searching.value = false; return; }
      const mine = ++seq;
      try {
        const res = await api.searchUsers(q);
        if (mine === seq) { results.value = res.users; searchError.value = ''; }
      } catch (err) {
        if (mine === seq) searchError.value = err.message;
      } finally {
        if (mine === seq) searching.value = false;
      }
    }, 300);
    watch(query, () => { searching.value = true; search(); });

    const isFriend = (u) => list.value.some((f) => f.id === u.id);

    async function add(u) {
      await addFriend(u);
      await load();
      toast(`${u.name} adicionado(a)`);
    }

    async function remove(f) {
      if (!(await confirm(`Remover ${f.name} dos seus amigos?`, 'Amigos', { ok: 'Remover' }))) return;
      await removeFriend(f.id);
      await load();
    }

    const openProfile = (u) => props.f7router.navigate(`/user/${u.id}/`);

    return { store, query, results, searching, searchError, list, isFriend, add, remove, openProfile, load };
  },
};
</script>
