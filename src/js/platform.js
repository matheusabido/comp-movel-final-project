// Ponte para os plugins Cordova, com alternativas para o navegador (dev e testes e2e).
//   cordova-sqlite-storage      -> js/db/local.js
//   cordova-plugin-network-information
//   cordova-plugin-dialogs
//   cordova-plugin-camera
import { f7 } from 'framework7-vue';
import { escapeHtml, parseBase64 } from './util.js';

export const isCordova = () => typeof window.cordova !== 'undefined';

export function deviceReady() {
  return new Promise((resolve) => {
    if (!isCordova()) return resolve();
    document.addEventListener('deviceready', () => resolve(), { once: true });
  });
}

/* ---------- Rede (network-information) ---------- */
export function isOnline() {
  const c = navigator.connection;
  if (isCordova() && c && typeof window.Connection !== 'undefined' && c.type) {
    return c.type !== window.Connection.NONE;
  }
  return navigator.onLine !== false;
}

export function connectionType() {
  const c = navigator.connection;
  return (isCordova() && c?.type) || (navigator.onLine ? 'online' : 'none');
}

export function onConnectivityChange(cb) {
  const target = isCordova() ? document : window;
  target.addEventListener('online', () => cb(true));
  target.addEventListener('offline', () => cb(false));
}

/* ---------- Diálogos nativos (dialogs) ---------- */
const nativeDialogs = () => isCordova() && navigator.notification;

export function alert(message, title = 'Notas') {
  return new Promise((resolve) => {
    if (nativeDialogs()) return navigator.notification.alert(message, resolve, title, 'OK');
    f7.dialog.alert(escapeHtml(message), escapeHtml(title), resolve);
  });
}

export function confirm(message, title = 'Notas', { ok = 'OK', cancel = 'Cancelar' } = {}) {
  return new Promise((resolve) => {
    if (nativeDialogs()) {
      return navigator.notification.confirm(message, (i) => resolve(i === 1), title, [ok, cancel]);
    }
    f7.dialog.create({
      title: escapeHtml(title), text: escapeHtml(message),
      buttons: [{ text: escapeHtml(cancel), onClick: () => resolve(false) }, { text: escapeHtml(ok), strong: true, onClick: () => resolve(true) }],
    }).open();
  });
}

export function prompt(message, title = 'Notas', defaultText = '') {
  return new Promise((resolve) => {
    if (nativeDialogs()) {
      return navigator.notification.prompt(message, (r) => resolve(r.buttonIndex === 1 ? r.input1 : null), title, ['OK', 'Cancelar'], defaultText);
    }
    f7.dialog.prompt(escapeHtml(message), escapeHtml(title), (v) => resolve(v), () => resolve(null), defaultText);
  });
}

export function toast(text) {
  f7.toast.create({ text: escapeHtml(text), closeTimeout: 2200, position: 'bottom', cssClass: 'app-toast' }).open();
}

/* ---------- Câmera (camera) ---------- */
const MAX_SIDE = 1280;

function fileToJpegBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo não é uma imagem válida'));
      img.onload = () => {
        const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8).split(',')[1]);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function pickImageFromFile(file) {
  return fileToJpegBase64(file).then((base64) => ({ base64, mime: 'image/jpeg' }));
}

/** source: 'camera' | 'gallery'. Resolve {base64, mime} ou null se cancelado. */
export function takePicture(source = 'camera') {
  if (isCordova() && navigator.camera) {
    return new Promise((resolve, reject) => {
      navigator.camera.getPicture(
        (result) => {
          const { base64, mime } = parseBase64(result);
          resolve({ base64, mime: mime && /^image\/(jpeg|png)$/.test(mime) ? mime : 'image/jpeg' });
        },
        (err) => (/cancel|no image/i.test(String(err)) ? resolve(null) : reject(new Error(String(err)))),
        {
          quality: 75,
          destinationType: window.Camera.DestinationType.DATA_URL,
          sourceType: source === 'camera' ? window.Camera.PictureSourceType.CAMERA : window.Camera.PictureSourceType.PHOTOLIBRARY,
          encodingType: window.Camera.EncodingType.JPEG,
          mediaType: window.Camera.MediaType.PICTURE,
          targetWidth: MAX_SIDE,
          targetHeight: MAX_SIDE,
          correctOrientation: true,
        },
      );
    });
  }
  // Navegador: seletor de arquivo
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (source === 'camera') input.capture = 'environment';
    input.setAttribute('data-testid', 'image-file-input');
    input.style.display = 'none';
    input.onchange = () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return resolve(null);
      pickImageFromFile(file).then(resolve, reject);
    };
    document.body.appendChild(input);
    input.click();
  });
}

/* ---------- Links externos ---------- */
/** Normaliza o que o usuário digitou em um link seguro (http/https/mailto/tel) ou retorna null. */
export function normalizeUrl(value) {
  const v = String(value || '').trim();
  if (!v || /\s/.test(v)) return null;
  if (/^(https?:\/\/|mailto:|tel:)/i.test(v)) return v;
  if (/^[^@/]+@[^@/]+\.[a-z]{2,}$/i.test(v)) return `mailto:${v}`;
  if (/^\+?[\d()\-.]{6,}$/.test(v)) return `tel:${v.replace(/[^\d+]/g, '')}`;
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?([/?#].*)?$/i.test(v)) return `https://${v}`;
  return null;
}

/** Abre o link fora do app (navegador, e-mail, discador). */
export function openExternal(url) {
  if (!/^(https?:|mailto:|tel:)/i.test(url)) return;
  // No Cordova, navegar para um endereço fora do allow-navigation abre o app do sistema (allow-intent).
  if (isCordova()) window.location.href = url;
  else window.open(url, '_blank', 'noopener,noreferrer');
}

/* ---------- Aparelho (device) e status dos plugins ---------- */
export function deviceInfo() {
  const d = window.device;
  if (isCordova() && d) {
    return { model: `${d.manufacturer || ''} ${d.model || ''}`.trim(), system: `${d.platform} ${d.version}`, cordova: d.cordova };
  }
  return { model: 'Navegador', system: navigator.userAgent.split(') ')[0].split('(')[1] || 'Web', cordova: null };
}

/** Quais plugins nativos estão disponíveis agora (no navegador o app usa alternativas). */
export function pluginStatus() {
  return {
    sqlite: typeof window.sqlitePlugin?.openDatabase === 'function',
    camera: typeof navigator.camera?.getPicture === 'function',
    network: isCordova() && typeof window.Connection !== 'undefined',
    dialogs: typeof navigator.notification?.confirm === 'function',
    device: isCordova() && Boolean(window.device?.platform),
  };
}
