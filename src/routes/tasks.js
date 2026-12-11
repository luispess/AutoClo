const express = require('express');
const tasksManager = require('../tasks/manager');

const router = express.Router();

router.post('/', async (req, res, next) => {
  try {
    const { projectId, agentId, title, instructions, resourceScope, dependsOn } = req.body;
    if (!projectId || !title || !instructions) {
      return res.status(400).json({ error: 'projectId, title e instructions são obrigatórios.' });
    }
    const task = await tasksManager.createTask({ projectId, agentId, title, instructions, resourceScope, dependsOn });
    res.status(201).json(task);
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const task = await tasksManager.getTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Tarefa não encontrada.' });
    res.json(task);
  } catch (err) { next(err); }
});

// Designa (ou redesigna) o agente responsável pela tarefa.
router.patch('/:id/assign', async (req, res, next) => {
  try {
    const { agentId } = req.body;
    if (!agentId) return res.status(400).json({ error: 'agentId é obrigatório.' });
    const { query } = require('../db/pool');
    const { rows } = await query('UPDATE tasks SET agent_id = $2, updated_at = now() WHERE id = $1 RETURNING *', [req.params.id, agentId]);
    if (!rows[0]) return res.status(404).json({ error: 'Tarefa não encontrada.' });
    res.json(rows[0]);
  } catch (err) { next(err); }
});

module.exports = router;
