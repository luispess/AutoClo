const express = require('express');
const engine = require('../agents/engine');

const router = express.Router();

// Inicia uma execução para uma tarefa (precisa já ter um agente designado).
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
// (seu painel, um cron, ou um loop simples) até status sair de 'running'.
router.post('/:id/step', async (req, res, next) => {
  try {
    const rawToken = req.headers['x-google-access-token'];
    const googleAccessToken = typeof rawToken === 'string' && rawToken.trim() ? rawToken.trim() : undefined;
    const run = await engine.advanceRun(req.params.id, { googleAccessToken });
    res.json(run);
  } catch (err) { next(err); }
});

module.exports = router;
