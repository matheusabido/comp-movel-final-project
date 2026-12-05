import path from 'path';
import vue from '@vitejs/plugin-vue';

const SRC_DIR = path.resolve(__dirname, './src');
const PUBLIC_DIR = path.resolve(__dirname, './public');
// O build vai direto para o projeto Cordova.
const BUILD_DIR = path.resolve(__dirname, './cordova/www');

export default {
  plugins: [vue()],
  root: SRC_DIR,
  // .env.production fica na raiz do projeto (não em src/)
  envDir: __dirname,
  base: '',
  publicDir: PUBLIC_DIR,
  build: {
    outDir: BUILD_DIR,
    assetsInlineLimit: 0,
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  resolve: { alias: { '@': SRC_DIR } },
  server: { host: true, port: 5173 },
  preview: { port: 4173 },
};
