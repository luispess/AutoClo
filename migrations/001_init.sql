-- =====================================================================
-- Agent Hub — schema inicial (Postgres / Neon)
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------
-- Agentes (uma instância configurada de um provedor: Claude, Gemini, etc.)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS agents (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL UNIQUE,
  provider      TEXT NOT NULL CHECK (provider IN ('grok', 'gemini', 'deepseek', 'cloudflare_workers', 'openrouter')),
  model         TEXT NOT NULL,
  system_prompt TEXT NOT NULL DEFAULT '',
  -- Permissões globais de arquivo/conector deste agente (podem ser restringidas por tarefa)
  permissions   JSONB NOT NULL DEFAULT '{
    "create": true,
    "modify": true,
    "delete": false,
    "connectors": []
  }'::jsonb,
  is_active     BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Skills (habilidades reutilizáveis: instruções + ferramentas liberadas)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS skills (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  -- lista de nomes de ferramentas (ver src/providers/tools.js) que essa skill libera
  allowed_tools JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Associação N:N entre agente e skill (skill individual por agente)
CREATE TABLE IF NOT EXISTS agent_skills (
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  skill_id UUID NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  PRIMARY KEY (agent_id, skill_id)
);

-- ---------------------------------------------------------------------
-- Projetos e tarefas
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS projects (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tasks (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id   UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  -- agente designado para esta tarefa; só ele pode executá-la (isolamento)
  agent_id     UUID REFERENCES agents(id) ON DELETE SET NULL,
  title        TEXT NOT NULL,
  instructions TEXT NOT NULL,
  -- caminhos/recursos (arquivos, pastas, repositórios) que esta tarefa pode tocar
  resource_scope JSONB NOT NULL DEFAULT '[]'::jsonb,
  status       TEXT NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending','queued','running','waiting_input','done','failed','cancelled')),
  depends_on   UUID[] NOT NULL DEFAULT '{}',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_agent ON tasks(agent_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);

-- ---------------------------------------------------------------------
-- Locks de recurso — garantem que dois agentes não mexam no mesmo
-- arquivo/pasta/repo ao mesmo tempo (isolamento entre IAs)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS resource_locks (
  resource_key TEXT PRIMARY KEY,         -- ex: "gdrive:/pasta/arquivo.docx" ou "github:org/repo:path"
  task_id      UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  agent_id     UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  locked_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at   TIMESTAMPTZ NOT NULL
);

-- ---------------------------------------------------------------------
-- Execuções (cada rodada do loop do agente) e passos
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS runs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id     UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  agent_id    UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  status      TEXT NOT NULL DEFAULT 'running'
              CHECK (status IN ('running','waiting_input','done','failed','cancelled')),
  messages    JSONB NOT NULL DEFAULT '[]'::jsonb, -- histórico completo da conversa do agente
  step_count  INTEGER NOT NULL DEFAULT 0,
  result      JSONB,
  error       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_runs_task ON runs(task_id);

-- ---------------------------------------------------------------------
-- Auditoria — toda ação de arquivo (criar/ler/modificar/excluir) fica
-- registrada, com quem (agente/tarefa) fez o quê
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_log (
  id          BIGSERIAL PRIMARY KEY,
  run_id      UUID REFERENCES runs(id) ON DELETE SET NULL,
  task_id     UUID REFERENCES tasks(id) ON DELETE SET NULL,
  agent_id    UUID REFERENCES agents(id) ON DELETE SET NULL,
  connector   TEXT NOT NULL,              -- 'google_drive' | 'github' | 'device_bridge' | ...
  action      TEXT NOT NULL,              -- 'create' | 'read' | 'modify' | 'delete' | 'list'
  resource_key TEXT NOT NULL,
  success     BOOLEAN NOT NULL,
  detail      JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_resource ON audit_log(resource_key);
CREATE INDEX IF NOT EXISTS idx_audit_agent ON audit_log(agent_id);

-- ---------------------------------------------------------------------
-- Fila de jobs para o bridge local (computador/celular do usuário).
-- O backend (Vercel) não acessa diretamente o seu computador/celular;
-- um pequeno agente local faz long-polling nesta fila e executa os
-- comandos de arquivo, reportando o resultado de volta.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS device_jobs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id      UUID REFERENCES runs(id) ON DELETE CASCADE,
  task_id     UUID REFERENCES tasks(id) ON DELETE CASCADE,
  agent_id    UUID REFERENCES agents(id) ON DELETE CASCADE,
  device_name TEXT NOT NULL,             -- ex: 'meu-notebook', 'meu-celular'
  action      TEXT NOT NULL,             -- 'create' | 'read' | 'modify' | 'delete' | 'list'
  resource_key TEXT NOT NULL,
  payload     JSONB NOT NULL DEFAULT '{}'::jsonb,
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending','claimed','done','failed')),
  result      JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  claimed_at  TIMESTAMPTZ,
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_device_jobs_status ON device_jobs(device_name, status);

-- ---------------------------------------------------------------------
-- Eventos recebidos via GitHub Webhook
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS webhook_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id TEXT NOT NULL,
  event       TEXT NOT NULL,
  action      TEXT,
  repository  TEXT,
  sender      TEXT,
  summary     TEXT NOT NULL DEFAULT '',
  payload     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_created ON webhook_events(created_at DESC);
