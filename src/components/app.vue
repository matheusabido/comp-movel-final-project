<template>
  <f7-app v-bind="f7params">
    <template v-if="store.ready">
      <f7-views v-if="store.user" :key="store.user.id" tabs class="safe-areas">
        <f7-toolbar tabbar icons bottom class="main-tabbar">
          <f7-link tab-link="#view-home" tab-link-active icon-md="material:sticky_note_2" text="Notas" data-testid="tab-notes" class="no-ripple" />
          <f7-link tab-link="#view-friends" icon-md="material:group" text="Amigos" data-testid="tab-friends" class="no-ripple" />
          <f7-link tab-link="#view-profile" icon-md="material:account_circle" text="Perfil" data-testid="tab-profile" class="no-ripple" />
        </f7-toolbar>
        <f7-view id="view-home" main tab tab-active url="/" :browser-history="false" />
        <f7-view id="view-friends" name="friends" tab url="/friends/" />
        <f7-view id="view-profile" name="profile" tab url="/profile/" />
      </f7-views>
      <login-screen v-else />
    </template>
    <div v-else class="boot-splash">
      <img src="../assets/logo.png" alt="" width="72" height="72">
    </div>
  </f7-app>
</template>

<script>
import { onMounted } from 'vue';
import { f7, f7ready } from 'framework7-vue';
import routes from '../js/routes.js';
import { store } from '../js/store.js';
import LoginScreen from './login-screen.vue';

export default {
  components: { LoginScreen },
  setup() {
    const f7params = {
      name: 'Notas',
      theme: 'md',
      colors: { primary: '#d9822b' },
      darkMode: false,
      routes,
      touch: {
        tapHold: true,
        // Padrão do F7 sem o seletor `button`: os <button> próprios do app não têm position: relative,
        // então a onda do ripple (absoluta) aparecia no canto da tela. Eles usam feedback via CSS (:active).
        touchRippleElements: '.ripple, .link, .item-link, .list label.item-content, .list-button, .links-list a, .button, .input-clear-button, .dialog-button, .tab-link, .item-radio, .item-checkbox, .actions-button, .searchbar-disable-button, .fab a, .checkbox, .radio, .data-table .sortable-cell:not(.input-cell), .notification-close-button, .stepper-button, .stepper-button-minus, .stepper-button-plus, .list.accordion-list .accordion-item-toggle',
      },
      view: { iosDynamicNavbar: false, mdSwipeBack: true },
      toast: { closeTimeout: 2200 },
      // Links dentro das notas não são rotas do app (o editor trata o toque).
      clicks: { externalLinks: '.external, .ql-editor a' },
    };

    onMounted(() => {
      f7ready(() => {
        // A barra de abas some no editor de nota (mais espaço para escrever).
        f7.on('pageBeforeIn', (page) => {
          if (page.name === 'note') f7.toolbar.hide('.main-tabbar', false);
          else if (page.view?.el?.closest('.views')) f7.toolbar.show('.main-tabbar', false);
        });
        // Botão "voltar" do Android: fecha modais, volta na navegação ou sai do app.
        document.addEventListener('backbutton', (e) => {
          e.preventDefault();
          if (document.querySelector('.modal-in')) {
            f7.dialog.close(); f7.popup.close(); f7.sheet.close(); f7.actions.close(); f7.popover.close();
            return;
          }
          const view = f7.views.current || f7.views.main;
          if (view && view.history.length > 1) view.router.back();
          else if (view && view.el.id !== 'view-home') f7.tab.show('#view-home');
          else navigator.app?.exitApp();
        }, false);
      });
    });

    return { f7params, store };
  },
};
</script>
