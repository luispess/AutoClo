# Agent Hub — Front End

Painel web (React + Vite) para o [Agent Hub Backend](../agent-hub-backend): gerenciar
agentes de IA, skills, projetos/tarefas, rodar execuções e acompanhar os jobs do
bridge de dispositivo (computador/celular).

## Rodando local

```bash
npm install
npm run dev
# http://localhost:5173
```

Na primeira tela ("Conexão"), informe:
- a URL do backend (local, ex. `http://localhost:3000`, ou já publicada na Vercel);
- o `HUB_API_TOKEN` configurado no `.env` do backend.

Esses dois valores ficam salvos só no `localStorage` do seu navegador — nunca
passam por nenhum servidor além do próprio backend.

> O backend já vem com CORS liberado (`cors()` em `src/app.js`), então chamar
> de `localhost:5173` ou de outro domínio na Vercel funciona sem configuração extra.

## Deploy na Vercel

```bash
npm i -g vercel   # se ainda não tiver
vercel
```

Pode ser um projeto Vercel **separado** do backend (recomendado) — é só um
site estático depois do build (`vite build` gera `dist/`). O `vercel.json`
já está configurado para isso.

## Telas

- **Conexão**: configura URL + token do backend e testa a conexão.
- **Agentes**: cria/edita/exclui agentes (provedor, modelo, system prompt, permissões de arquivo, conectores liberados) e atribui skills a cada um.
- **Skills**: cria/edita/exclui habilidades reutilizáveis (instruções + ferramentas liberadas).
- **Projetos**: cria projetos e, dentro de cada um, cria tarefas — designando o agente responsável, o escopo de recursos (o que a tarefa pode tocar) e dependências entre tarefas.
- **Tarefa**: reatribui o agente, inicia uma execução e avança passo a passo (ou "roda até terminar"), vendo a conversa completa do agente (texto, chamadas de ferramenta e resultados).
- **Dispositivos**: acompanha os jobs enfileirados para o agente local do seu computador/celular.

## Estrutura

```
src/api.js                      cliente HTTP da API do backend
src/components/                 layout, contexto de conexão, badges
src/pages/                      uma página por rota
vercel.json                     config de deploy estático na Vercel
```
# AutoClo
