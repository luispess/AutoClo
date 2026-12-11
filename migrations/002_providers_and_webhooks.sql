-- =====================================================================
-- Atualiza constraint de provedores para os 5 modelos ativos e garante
-- tabela de eventos de webhook em bancos Neon pré-existentes.
-- =====================================================================

ALTER TABLE agents DROP CONSTRAINT IF EXISTS agents_provider_check;
ALTER TABLE agents
  ADD CONSTRAINT agents_provider_check
  CHECK (provider IN ('grok', 'gemini', 'deepseek', 'cloudflare_workers', 'openrouter'));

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
