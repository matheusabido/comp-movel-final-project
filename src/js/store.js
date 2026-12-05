import { reactive } from 'vue';

// Estado global reativo do app.
export const store = reactive({
  ready: false,
  user: null, // { id, name, email, created_at }
  online: true,
  syncing: false,
  pending: 0, // ações na fila de sincronização
  lastSyncAt: null,
  lastSyncError: null,
  dataVersion: 0, // incrementa quando dados locais mudam -> páginas recarregam
});

export const dataChanged = () => { store.dataVersion++; };
