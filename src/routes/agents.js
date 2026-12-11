const express = require('express');
const registry = require('../agents/registry');
const { VALID_PROVIDERS } = require('../providers');

const router = express.Router();

router.post('/', async (req, res, next) => {
  try {
    const { name, provider, model, systemPrompt, permissions } = req.body;
    if (!name || !provider || !model) {
      return res.status(400).json({ error: 'name, provider e model são obrigatórios.' });
    }
    if (!VALID_PROVIDERS.includes(provider)) {
      return res.status(400).json({ error: `Provedor inválido. Use um de: ${VALID_PROVIDERS.join(', ')}.` });
    }
    const agent = await registry.createAgent({ name, provider, model, systemPrompt, permissions });
    res.status(201).json(agent);
  } catch (err) { next(err); }
});

router.get('/', async (req, res, next) => {
  try { res.json(await registry.listAgents()); } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const agent = await registry.getAgent(req.params.id);
    if (!agent) return res.status(404).json({ error: 'Agente não encontrado.' });
    const skills = await registry.getAgentSkills(req.params.id);
    res.json({ ...agent, skills });
  } catch (err) { next(err); }
});

router.patch('/:id', async (req, res, next) => {
  try {
    if (req.body.provider !== undefined && !VALID_PROVIDERS.includes(req.body.provider)) {
      return res.status(400).json({ error: `Provedor inválido. Use um de: ${VALID_PROVIDERS.join(', ')}.` });
    }
    const agent = await registry.updateAgent(req.params.id, req.body);
    if (!agent) return res.status(404).json({ error: 'Agente não encontrado.' });
    res.json(agent);
  } catch (err) { next(err); }
});

router.delete('/:id', async (req, res, next) => {
  try { await registry.deleteAgent(req.params.id); res.status(204).end(); } catch (err) { next(err); }
});

router.post('/:id/skills/:skillId', async (req, res, next) => {
  try { await registry.assignSkill(req.params.id, req.params.skillId); res.status(204).end(); } catch (err) { next(err); }
});

router.delete('/:id/skills/:skillId', async (req, res, next) => {
  try { await registry.unassignSkill(req.params.id, req.params.skillId); res.status(204).end(); } catch (err) { next(err); }
});

module.exports = router;
