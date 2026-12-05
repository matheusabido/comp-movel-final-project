import { createApp } from 'vue';
import Framework7 from 'framework7/lite-bundle';
import Framework7Vue, { registerComponents } from 'framework7-vue/bundle';
import 'framework7/css/bundle';

import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/merriweather/400.css';
import '@fontsource/merriweather/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/700.css';
import '@fontsource/caveat/400.css';
import '@fontsource/caveat/700.css';

import '../css/icons.css';
import '../css/app.css';

import App from '../components/app.vue';
import { deviceReady } from './platform.js';
import { boot } from './session.js';

Framework7.use(Framework7Vue);

// Alguns WebViews (ex.: Samsung/Android 17) informam safe-area-insets mesmo quando o WebView
// já fica fora das barras do sistema, o que duplicaria o espaçamento. Nesse caso, zera os insets.
function fixSafeAreas() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const insets = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  probe.remove();
  // WebView não cobre a tela inteira => já está fora das barras do sistema; os insets não se aplicam.
  if (insets > 0 && window.innerHeight < window.screen.height - 4) {
    document.documentElement.classList.add('no-safe-areas');
  }
}

deviceReady().then(async () => {
  fixSafeAreas();
  const app = createApp(App);
  registerComponents(app);
  app.mount('#app');
  try {
    await boot();
  } catch (err) {
    console.error('Falha ao iniciar', err);
    document.body.setAttribute('data-boot-error', String(err?.message || err));
  }
});
