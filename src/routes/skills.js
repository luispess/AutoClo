const express = require('express');
const skills = require('../skills/loader');

const router = express.Router();

router.post('/', async (req, res, next) => {
  try {
    const { name, description, instructions, allowedTools } = req.body;
    if (!name) return res.status(400).json({ error: 'name é obrigatório.' });
    res.status(201).json(await skills.createSkill({ name, description, instructions, allowedTools }));
  } catch (err) { next(err); }
});

router.get('/', async (req, res, next) => {
  try { res.json(await skills.listSkills()); } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const skill = await skills.getSkill(req.params.id);
    if (!skill) return res.status(404).json({ error: 'Skill não encontrada.' });
    res.json(skill);
  } catch (err) { next(err); }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const skill = await skills.updateSkill(req.params.id, req.body);
    if (!skill) return res.status(404).json({ error: 'Skill não encontrada.' });
    res.json(skill);
  } catch (err) { next(err); }
});

router.delete('/:id', async (req, res, next) => {
  try { await skills.deleteSkill(req.params.id); res.status(204).end(); } catch (err) { next(err); }
});

module.exports = router;
