const express = require('express');
const engine = require('../agents/engine');
const { getOAuthSession } = require('../oauth/store');
const { SESSION_COOKIE_NAME } = require('../auth/githubOAuth');

const router = express.Router();

// Lista execuções (opcionalmente de uma tarefa). Não devolve `messages`
// para manter a resposta leve; GET /api/runs/:id traz o histórico completo.
router.get('/', async (req, res, next) => {
  try {
    const taskId = typeof req.query.taskId === 'string' ? req.query.taskId : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const runs = await engine.listRuns({ taskId, limit });
    res.json(runs);
  } catch (err) { next(err); }
});

// Inicia uma execução para uma tarefa (precisa já ter um agente designado).
// Idempotente: se já existe run 'running' para a tarefa, devolve o run atual.
router.post('/', async (req, res, next) => {
  try {
    const { taskId } = req.body;
    if (!taskId) return res.status(400).json({ error: 'taskId é obrigatório.' });
    const run = await engine.createRun({ taskId });
    res.status(201).json(run);
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const run = await engine.getRun(req.params.id);
    if (!run) return res.status(404).json({ error: 'Execução não encontrada.' });
    res.json(run);
  } catch (err) { next(err); }
});

// Avança a execução em até MAX_STEPS_PER_REQUEST passos. Chame repetidamente
// (painel ou cron) até status sair de 'running'.
router.post('/:id/step', async (req, res, next) => {
  try {
    const rawToken = req.headers['x-google-access-token'];
    const googleAccessToken = typeof rawToken === 'string' && rawToken.trim() ? rawToken.trim() : undefined;

    // O conector GitHub usa o token OAuth da sessão do navegador; o cron
    // cai para a sessão persistida mais recente (hub single-tenant).
    let githubAccessToken;
    const sid = req.cookies?.[SESSION_COOKIE_NAME];
    if (sid) {
      const session = await getOAuthSession(sid).catch(() => null);
      githubAccessToken = session?.accessToken;
    }

    const run = await engine.advanceRun(req.params.id, { googleAccessToken, githubAccessToken });
    res.json(run);
  } catch (err) { next(err); }
});

// Cancelamento cooperativo. Se ninguém está executando agora, cancela na
// hora; se um passo está em andamento, marca a flag e ele para no próximo
// ponto seguro.
router.post('/:id/cancel', async (req, res, next) => {
  try {
    const run = await engine.getRun(req.params.id);
    if (!run) return res.status(404).json({ error: 'Execução não encontrada.' });
    if (!['running', 'waiting_input'].includes(run.status)) {
      return res.status(409).json({ error: 'Esta execução não está ativa.', status: run.status });
    }

    const leaseActive =
      run.lease_expires_at && new Date(run.lease_expires_at).getTime() > Date.now();
    if (run.status === 'waiting_input' || !leaseActive) {
      return res.json(await engine.cancelRun(run.id));
    }

    const updated = await engine.requestCancel(run.id);
    return res.json({
      ...updated,
      note: 'Cancelamento solicitado. A execução vai parar no próximo passo.',
    });
  } catch (err) { next(err); }
});

module.exports = router;
