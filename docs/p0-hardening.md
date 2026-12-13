# P0 hardening — o que mudou e como implantar

Este pacote fecha os bloqueadores identificados na auditoria do AutoClo.
Nada aqui muda o produto para o usuário final além de tornar a autenticação
mais segura e a execução recuperável.

## 1. Autenticação fail-closed + cookie httpOnly

- Sem `HUB_API_TOKEN`, toda a API responde **503** em vez de abrir.
- O painel troca o token por um cookie de sessão **httpOnly, assinado
  (HMAC-SHA256), 7 dias**, via `POST /api/auth/session`. O token não é mais
  salvo no `localStorage`; a UI migra automaticamente quem tinha o valor antigo.
- `Authorization: Bearer <HUB_API_TOKEN>` continua funcionando para scripts,
  testes e agentes locais.
- Comparações de token usam tempo constante; login tem rate limit por IP
  (10/min por instância).
- Mutações autenticadas por cookie exigem `Origin` igual ao host (CSRF).

**Variáveis obrigatórias novas:** `JWT_SECRET` e, recomendado,
`TOKEN_ENCRYPTION_KEY`.

> Limitação conhecida: o cookie é stateless. `DELETE /api/auth/session`
> remove o cookie do navegador, mas um cookie previamente roubado continua
> válido até expirar (7 dias). Revogação global exigiria uma tabela de
> sessões; fica como próximo passo.

## 2. OAuth do GitHub durável e funcional

- Estados de CSRF e sessões OAuth agora ficam no Postgres
  (`oauth_states`, `oauth_sessions`), criptografados com AES-256-GCM.
  Sobrevivem a cold starts e funcionam com múltiplas instâncias.
- O conector GitHub usa, nesta ordem: token explícito da chamada → token da
  sessão OAuth do navegador → sessão OAuth persistida mais recente (cron) →
  `GITHUB_TOKEN`. Ou seja, o botão “Conectar GitHub” passa a alimentar as
  ações dos agentes de verdade.
- `POST /api/webhooks/github` sem `GITHUB_WEBHOOK_SECRET` responde **503**
  com mensagem clara (antes era 500).

## 3. Execução durável, idempotente e cancelável

- `runs` ganhou `lease_expires_at`, `locked_by`, `cancel_requested`,
  `pending_tool_calls` e `pending_results`.
- **Lease:** só uma requisição avança um run por vez. Chamadas concorrentes
  recebem **409** em vez de duplicar o trabalho.
- **Persistência incremental:** a resposta do modelo é gravada antes das
  tools; o resultado de cada tool é gravado em `run_actions` antes de seguir.
- **No máximo uma vez:** ações que alteram dados registram a intenção antes
  da execução. Se o processo morrer no meio, a retomada devolve um erro
  “interrompida” em vez de repetir commit/escrita/exclusão. Leituras podem
  ser repetidas com segurança.
- **Cancelamento:** `POST /api/runs/:id/cancel` — imediato se o run está
  ocioso, cooperativo se um passo está em andamento.
- **Histórico:** `GET /api/runs?taskId=...` lista execuções; a tela da
  tarefa recarrega o run mais recente e permite alternar entre execuções.
- **Worker externo:** `GET|POST /api/cron/advance` (Bearer `CRON_SECRET`)
  avança runs com lease livre. O workflow
  `.github/workflows/advance-runs.yml` chama o endpoint a cada 10 minutos.
  Sem isso, execuções longas só avançam com o painel aberto.
- `vercel.json` define `maxDuration: 60` para a função.

## 4. Diagnóstico real em vez de UI enganosa

- `GET /api/health` continua público e mínimo.
- `GET /api/health/deep` (autenticado) informa banco, R2, provedores,
  GitHub (OAuth/webhook/token), Google, bridge, cron e APK, sem expor
  segredos. Retorna `ok`, `degraded` ou `error` com listas de erros/avisos.
- O cabeçalho só mostra **“conectado”** quando existe sessão válida — não
  basta `/api/health` responder.
- A tela de Conexão mostra “entre para ver” quando não há sessão, e
  “Memória (não persistente)” quando falta `DATABASE_URL`, em vez de fingir
  que o Neon está conectado.

## 5. APK com URL estável

- `ANDROID_APK_URL` aponta para GitHub Releases/R2/Vercel Blob. A rota
  `/api/android/apk` redireciona (302) para essa URL; o status fica
  `available: true` sem precisar versionar o binário.
- Sem a variável e sem build local, o status é `available: false` com dica
  de configuração (sem 500).

## Implantação

1. Configure as variáveis da seção 1 (`JWT_SECRET`, `TOKEN_ENCRYPTION_KEY`)
   e, para os recursos correspondentes: `CRON_SECRET`,
   `GITHUB_WEBHOOK_SECRET`, `ANDROID_APK_URL`.
2. Faça o deploy. As migrações rodam automaticamente no primeiro acesso ao
   banco, serializadas por advisory lock e registradas em
   `schema_migrations`.
3. No GitHub, crie o secret `CRON_SECRET` (mesmo valor da Vercel) e,
   opcionalmente, a variable `APP_URL`.
4. Clientes existentes: o Bearer continua válido; a UI migra o token antigo
   do `localStorage` para cookie e apaga o valor salvo.

## Limitações que permanecem (fora do escopo P0)

- Google Drive ainda guarda o access token só em memória e pede 13 escopos
  (reduzir para `drive.file` é P1).
- Runs em `waiting_input` não têm caminho de resposta/retomada na UI.
- Hub single-tenant: o token do GitHub do dono é usado como credencial do
  conector quando não há navegador.
- GitHub Actions pode atrasar o cron em horários de pico; para SLA melhor,
  usar Vercel Cron (Pro) ou um scheduler dedicado.
