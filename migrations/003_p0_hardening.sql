-- =====================================================================
-- P0 hardening: estado durável de OAuth, execução idempotente e
-- controle de concorrência do motor de agentes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- OAuth do GitHub: estados de CSRF e sessões deixam de viver em memória
-- (na Vercel cada instância tem sua própria memória e cold starts apagam
-- tudo). Os tokens são gravados criptografados pela aplicação.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS oauth_states (
  state      TEXT PRIMARY KEY,
  provider   TEXT NOT NULL DEFAULT 'github',
  nonce_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_oauth_states_expires ON oauth_states(expires_at);

CREATE TABLE IF NOT EXISTS oauth_sessions (
  id            TEXT PRIMARY KEY,
  provider      TEXT NOT NULL DEFAULT 'github',
  access_token  TEXT NOT NULL,          -- AES-256-GCM (src/utils/secure.js)
  refresh_token TEXT,                   -- AES-256-GCM, quando o provedor emitir
  user_info     JSONB,
  expires_at    TIMESTAMPTZ NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_oauth_sessions_provider ON oauth_sessions(provider, expires_at DESC);

-- ---------------------------------------------------------------------
-- Execução durável: estado pendente da última chamada ao modelo +
-- lease por run (impede duas requisições avançarem o mesmo run).
-- ---------------------------------------------------------------------
ALTER TABLE runs ADD COLUMN IF NOT EXISTS pending_tool_calls JSONB;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS pending_results JSONB;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS locked_by TEXT;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS cancel_requested BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_runs_status_lease ON runs(status, lease_expires_at);

-- ---------------------------------------------------------------------
-- Registro idempotente de cada tool call já executada. O motor consulta
-- esta tabela antes de repetir uma ação após timeout/retry, evitando
-- duplicar commits, escritas e exclusões.
--
-- Semântica: a linha é criada ANTES da execução (result NULL). Se o
-- processo morrer no meio, a próxima tentativa encontra a linha sem
-- resultado e trata como "interrompida" em vez de executar de novo.
-- Ações de leitura podem ser repetidas com segurança e atualizam a linha.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS run_actions (
  run_id       UUID NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  tool_use_id  TEXT NOT NULL,
  tool_name    TEXT NOT NULL,
  connector    TEXT,
  action       TEXT,
  resource_key TEXT,
  input        JSONB NOT NULL DEFAULT '{}'::jsonb,
  result       JSONB,
  is_error     BOOLEAN NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (run_id, tool_use_id)
);

CREATE INDEX IF NOT EXISTS idx_run_actions_run ON run_actions(run_id, created_at);
