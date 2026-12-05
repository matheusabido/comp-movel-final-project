-- Modelo remoto (Postgres / futuro RDS). Todas as PKs são UUID.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  name          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_uq ON users (lower(email));

-- Notas. O id é gerado no aparelho (offline-first), por isso não tem DEFAULT obrigatório.
CREATE TABLE IF NOT EXISTS notes (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title         TEXT NOT NULL DEFAULT '',
  content_html  TEXT NOT NULL DEFAULT '',
  content_text  TEXT NOT NULL DEFAULT '',
  color         TEXT NOT NULL DEFAULT 'default',
  visibility    TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS notes_owner_idx ON notes (owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS notes_public_idx ON notes (owner_id) WHERE visibility = 'public' AND deleted_at IS NULL;

-- Amizade unidirecional: adicionar não exige confirmação.
CREATE TABLE IF NOT EXISTS friendships (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT friendships_uq UNIQUE (user_id, friend_id),
  CONSTRAINT friendships_not_self CHECK (user_id <> friend_id)
);

-- Compartilhamento de nota com usuários específicos (somente leitura).
CREATE TABLE IF NOT EXISTS note_shares (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id       UUID NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  recipient_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission    TEXT NOT NULL DEFAULT 'read' CHECK (permission IN ('read')),
  shared_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT note_shares_uq UNIQUE (note_id, recipient_id)
);
CREATE INDEX IF NOT EXISTS note_shares_recipient_idx ON note_shares (recipient_id);

-- Imagens das notas. O binário fica no S3 (Silo em dev); aqui só os metadados.
CREATE TABLE IF NOT EXISTS attachments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id      UUID NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  owner_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  storage_key  TEXT NOT NULL,
  mime_type    TEXT NOT NULL,
  size_bytes   INTEGER NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS attachments_note_idx ON attachments (note_id);
