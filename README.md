# Notas

App Android (Apache Cordova) de notas com editor rich text, fotos, amigos e compartilhamento.
Funciona offline: as notas ficam salvas no celular (SQLite) e sincronizam com o servidor (Postgres + S3) quando há internet.

## Como rodar

Precisa de: Node, Docker, Java 17, Android SDK e Gradle, com o celular conectado por USB e a depuração USB ativada ou emulador.

```bash
# 1. Instalar dependências
npm install
cd backend && npm install && cd ..
cd cordova && npm install && cd ..

# 2. Instalar e abrir o app no celular (usa a API de produção: https://notas.peguei.gripe)
npm run android:run
```

Para usar um servidor local em vez da produção:

```bash
npm run backend:up          # banco, armazenamento de fotos e API no Docker
npm run android:run:local   # app apontando para http://localhost:3000 (via adb reverse)
```

A URL de produção fica em `.env.production` (`VITE_API_URL`). O deploy da API na AWS está descrito em `backend/docker-compose.yml`.

Para testar no navegador em vez do celular: `npm run dev` e abra http://localhost:5173.
