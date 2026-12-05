<template>
  <f7-popup class="about-popup" :opened="opened" swipe-to-close data-testid="about-popup" @popup:closed="$emit('closed')">
    <f7-page>
      <f7-navbar title="Sobre o app">
        <f7-nav-right>
          <f7-link popup-close icon-md="material:close" aria-label="Fechar" />
        </f7-nav-right>
      </f7-navbar>
      <div class="about-body">
        <div class="about-hero">
          <img src="../assets/logo.png" alt="" width="56" height="56">
          <div>
            <h2>Notas</h2>
            <p>Versão 1.0.0 · Apache Cordova + Framework7</p>
          </div>
        </div>

        <div class="settings-section">
          <div class="section-label">Como funciona</div>
          <ol class="about-steps">
            <li><strong>Tudo fica salvo no aparelho primeiro.</strong> Notas, amigos e fotos vão para o banco SQLite do celular, então o app funciona sem internet.</li>
            <li><strong>Cada alteração entra numa fila.</strong> Criar, editar, excluir, compartilhar ou adicionar amigo vira uma ação pendente.</li>
            <li><strong>Com internet, o app sincroniza.</strong> A fila é enviada ao servidor (fotos vão para o armazenamento S3) e as novidades são baixadas. Se a mesma nota mudar em dois lugares, vale a edição mais recente.</li>
            <li><strong>Notas começam privadas.</strong> Nas configurações da nota você pode torná-la pública (aparece no seu perfil) ou compartilhá-la com amigos, que só podem ler.</li>
            <li><strong>Amigos sem convite.</strong> Busque alguém pelo e-mail e adicione na hora, sem precisar de confirmação.</li>
          </ol>
        </div>

        <div class="settings-section">
          <div class="section-label">Plugins Cordova</div>
          <ul class="about-plugins">
            <li v-for="p in plugins" :key="p.id" :data-testid="`plugin-${p.id}`">
              <i class="material-icons plugin-icon">{{ p.icon }}</i>
              <span class="who">
                <strong>{{ p.name }}</strong>
                <small>{{ p.text }}</small>
              </span>
              <span class="plugin-state" :class="{ on: status[p.id] }">{{ status[p.id] ? 'ativo' : 'web' }}</span>
            </li>
          </ul>
        </div>

        <div class="settings-section">
          <div class="section-label">Este aparelho <small>(cordova-plugin-device)</small></div>
          <div class="about-device" data-testid="about-device">
            <div><span>Modelo</span><strong>{{ info.model }}</strong></div>
            <div><span>Sistema</span><strong>{{ info.system }}</strong></div>
            <div v-if="info.cordova"><span>Cordova</span><strong>{{ info.cordova }}</strong></div>
            <div><span>Servidor</span><strong>{{ apiUrl }}</strong></div>
          </div>
        </div>
      </div>
    </f7-page>
  </f7-popup>
</template>

<script>
import { computed } from 'vue';
import { deviceInfo, pluginStatus } from '../js/platform.js';
import { getApiUrl } from '../js/config.js';

const PLUGINS = [
  { id: 'sqlite', icon: 'storage', name: 'SQLite Storage', text: 'Banco local: notas, amigos, fotos e fila de sincronização. Mantém tudo após fechar o app.' },
  { id: 'network', icon: 'wifi', name: 'Network Information', text: 'Detecta quando o aparelho fica offline/online para pausar ou retomar a sincronização.' },
  { id: 'camera', icon: 'photo_camera', name: 'Camera', text: 'Tira fotos ou escolhe da galeria para inserir nas notas.' },
  { id: 'dialogs', icon: 'chat_bubble', name: 'Dialogs', text: 'Alertas, confirmações e campos nativos (excluir nota, sair, inserir link, aviso de sem conexão).' },
  { id: 'device', icon: 'smartphone', name: 'Device', text: 'Informações do aparelho mostradas nesta tela.' },
];

export default {
  props: { opened: Boolean },
  emits: ['closed'],
  setup(props) {
    // Recalcula ao abrir (os plugins carregam no deviceready)
    const status = computed(() => (props.opened, pluginStatus()));
    const info = computed(() => (props.opened, deviceInfo()));
    return { plugins: PLUGINS, status, info, apiUrl: computed(() => (props.opened, getApiUrl())) };
  },
};
</script>
