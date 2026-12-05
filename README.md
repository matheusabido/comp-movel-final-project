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

# 2. Subir o servidor (banco, armazenamento de fotos e API)
npm run backend:up

# 3. Instalar e abrir o app no celular
npm run android:run
```

Para testar no navegador em vez do celular: `npm run dev` e abra http://localhost:5173.
