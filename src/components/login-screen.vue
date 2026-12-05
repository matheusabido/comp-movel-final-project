<template>
  <div class="login-screen-root safe-areas" data-testid="login-screen">
    <div class="login-card">
      <div class="brand">
        <img src="../assets/logo.png" alt="" width="64" height="64">
        <h1>Notas</h1>
        <p>Suas ideias em rich text, offline e compartilháveis.</p>
      </div>

      <div class="auth-switch" role="tablist">
        <button type="button" :class="{ active: mode === 'login' }" data-testid="mode-login" @click="setMode('login')">Entrar</button>
        <button type="button" :class="{ active: mode === 'register' }" data-testid="mode-register" @click="setMode('register')">Criar conta</button>
      </div>

      <form novalidate @submit.prevent="submit">
        <label v-if="mode === 'register'" class="field">
          <span>Nome</span>
          <input v-model="name" type="text" autocomplete="name" maxlength="80" placeholder="Como você quer ser chamado" data-testid="input-name">
        </label>
        <label class="field">
          <span>E-mail</span>
          <input v-model="email" type="email" autocomplete="email" inputmode="email" autocapitalize="off" placeholder="voce@email.com" data-testid="input-email">
        </label>
        <label class="field">
          <span>Senha</span>
          <div class="password-wrap">
            <input v-model="password" :type="showPassword ? 'text' : 'password'" :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
              placeholder="Mínimo de 6 caracteres" data-testid="input-password">
            <button type="button" class="eye" :aria-label="showPassword ? 'Ocultar senha' : 'Mostrar senha'" @click="showPassword = !showPassword">
              <i class="material-icons">{{ showPassword ? 'visibility_off' : 'visibility' }}</i>
            </button>
          </div>
        </label>

        <p v-if="error" class="form-error" role="alert" data-testid="auth-error">{{ error }}</p>

        <button type="submit" class="primary-btn" :disabled="loading" data-testid="auth-submit">
          <span v-if="loading" class="spinner" />
          {{ mode === 'login' ? 'Entrar' : 'Criar conta' }}
        </button>
      </form>

      <p v-if="!store.online" class="offline-hint"><i class="material-icons">cloud_off</i> Você está offline. Conecte-se para entrar.</p>

      <button type="button" class="server-link" data-testid="server-config" @click="changeServer">
        <i class="material-icons">dns</i> Servidor: {{ apiUrl }}
      </button>
    </div>
  </div>
</template>

<script>
import { ref } from 'vue';
import { store } from '../js/store.js';
import { login, register } from '../js/session.js';
import { getApiUrl, setApiUrl } from '../js/config.js';
import { prompt, alert } from '../js/platform.js';

export default {
  setup() {
    const mode = ref('login');
    const name = ref('');
    const email = ref('');
    const password = ref('');
    const error = ref('');
    const loading = ref(false);
    const showPassword = ref(false);
    const apiUrl = ref(getApiUrl());

    const setMode = (m) => { mode.value = m; error.value = ''; };

    async function submit() {
      error.value = '';
      if (mode.value === 'register' && !name.value.trim()) { error.value = 'Informe seu nome.'; return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) { error.value = 'Informe um e-mail válido.'; return; }
      if (password.value.length < 6) { error.value = 'A senha deve ter pelo menos 6 caracteres.'; return; }
      loading.value = true;
      try {
        if (mode.value === 'login') await login(email.value, password.value);
        else await register(name.value, email.value, password.value);
      } catch (err) {
        error.value = err.message || 'Não foi possível entrar.';
      } finally {
        loading.value = false;
      }
    }

    async function changeServer() {
      const value = await prompt('Endereço do servidor da API (ex.: http://192.168.0.10:3000). Deixe vazio para o padrão.', 'Servidor', apiUrl.value);
      if (value === null) return;
      try {
        setApiUrl(value);
        apiUrl.value = getApiUrl();
      } catch (err) {
        alert(err.message, 'Servidor');
      }
    }

    return { store, mode, name, email, password, error, loading, showPassword, apiUrl, setMode, submit, changeServer };
  },
};
</script>
