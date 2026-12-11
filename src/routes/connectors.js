// Rotas usadas pelo pequeno agente local (bridge) que roda no SEU
// computador/celular — veja src/connectors/localBridge.js para o porquê.
const express = require('express');
const { requireDeviceToken } = require('../middleware/auth');
const bridge = require('../connectors/localBridge');

const router = express.Router();
router.use(requireDeviceToken);

// O agente local chama isso em loop (long-poll simples) perguntando se
// tem trabalho para ele.
router.get('/jobs/next', async (req, res, next) => {
  try {
    const deviceName = req.query.device;
    if (!deviceName) return res.status(400).json({ error: 'Informe ?device=nome-do-dispositivo.' });
    const job = await bridge.claimNextJob({ deviceName });
    res.json({ job });
  } catch (err) { next(err); }
});

// O agente local devolve o resultado da ação que executou na máquina dele.
router.post('/jobs/:id/result', async (req, res, next) => {
  try {
    const { success, result } = req.body;
    const job = await bridge.submitJobResult({ jobId: req.params.id, success: !!success, result });
    res.json(job);
  } catch (err) { next(err); }
});

router.get('/jobs/:id', async (req, res, next) => {
  try {
    const job = await bridge.getJob(req.params.id);
    if (!job) return res.status(404).json({ error: 'Job não encontrado.' });
    res.json(job);
  } catch (err) { next(err); }
});

module.exports = router;
