# AutoClo — Agent Hub

Hub pessoal para orquestrar agentes de IA com permissões por tarefa,
conectores (Google Drive, GitHub, R2 e bridge local/celular), auditoria e
execução passo a passo. É um app **full-stack**: React + Vite no navegador e
um backend Express que roda como função serverless na Vercel (`api/index.js`).

## Rodando local

```bash
npm install
cp .env.example .env      # preencha HUB_API_TOKEN e, se quiser, DATABASE_URL
npm run dev               # build do frontend + Express em http://localhost:3000
```

O `npm run dev` faz `vite build` e sobe o Express, que serve `dist/` e a API
na mesma porta. Para desenvolver o frontend com HMR, rode `npx vite` (porta
3000) e o Express em outra porta com `PORT=3001 node src/server.js`,
apontando a tela de Conexão para ele.

Sem `DATABASE_URL`, o backend usa um banco **em memória** (volátil) — serve
para desenvolvimento, não para produção. Sem `HUB_API_TOKEN`, a API responde
**503** por segurança.

## Acesso

1. Abra a tela **Conexão**, informe a URL do backend e o `HUB_API_TOKEN`.
2. O token é trocado por um cookie de sessão `httpOnly` de 7 dias; ele não
   fica salvo no navegador.
3. Scripts podem continuar usando `Authorization: Bearer <HUB_API_TOKEN>`.

## Variáveis de ambiente

Todas estão documentadas em `.env.example`. As principais:

| Variável | Função |
|---|---|
| `HUB_API_TOKEN` | autentica o painel/API (fail-closed) |
| `JWT_SECRET` | assina o cookie de sessão |
| `TOKEN_ENCRYPTION_KEY` | criptografa tokens OAuth no Postgres |
| `DATABASE_URL` | Neon Postgres (sem ela, banco em memória) |
| `CRON_SECRET` | autentica `/api/cron/advance` |
| `GITHUB_CLIENT_ID/SECRET` | OAuth do GitHub |
| `GITHUB_WEBHOOK_SECRET` | valida webhooks do GitHub |
| `GEMINI_API_KEY`, `GROK_API_KEY`, … | provedores de modelo |
| `GOOGLE_CLIENT_ID/SECRET` | Google Drive via Firebase |
| `R2_*` | Cloudflare R2 |
| `DEVICE_BRIDGE_TOKEN` | bridge local/celular |
| `ANDROID_APK_URL` | URL estável do APK |

## Deploy na Vercel

```bash
npm i -g vercel
vercel
```

O `vercel.json` builda o frontend, roteia `/api/*` para `api/index.js` e
aplica headers de segurança/cache. As migrações rodam automaticamente no
primeiro acesso ao banco (ver `migrations/` e `docs/p0-hardening.md`).

Para execuções continuarem com o painel fechado, configure o secret
`CRON_SECRET` no repositório e habilite o workflow
`.github/workflows/advance-runs.yml` (ou use um scheduler próprio chamando
`POST /api/cron/advance`).

## Telas

- **Conexão**: sessão, diagnóstico real de infraestrutura, GitHub OAuth,
  Google Drive e cadastro rápido de agentes.
- **Agentes**: provedor, modelo, system prompt, permissões e skills.
- **Skills**: instruções + ferramentas liberadas.
- **Projetos**: tarefas com agente, escopo de recursos e dependências.
- **Tarefa**: inicia/continua/cancela execuções e mostra histórico completo.
- **Dispositivos**: jobs do bridge local e download do APK.
- **Storage/Drive**: R2 e Google Drive.

## Estrutura

```
api/index.js              entrypoint da função Vercel
src/app.js                rotas, CORS, cookies, health
src/agents/engine.js      motor de execução (lease, idempotência, retomada)
src/oauth/store.js        estados/sessões OAuth persistentes e criptografados
src/middleware/auth.js    Bearer + cookie, fail-closed, CSRF
src/routes/               API (agents, tasks, runs, cron, health, …)
src/pages/                telas React
src/providers/            adaptadores Gemini e OpenAI-compatíveis
src/connectors/           Drive, GitHub, R2, bridge local
migrations/               schema Postgres
docs/p0-hardening.md      detalhes do pacote de segurança/execução
```

## Testes

```bash
node --test test/
```

A suíte cobre permissões, escopos, R2, OAuth state, assinatura de webhook,
sessão/cookies/CSRF, health profundo, idempotência de runs e o motor de
execução de ponta a ponta com um provedor falso.
