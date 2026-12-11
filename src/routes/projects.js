const express = require('express');
const tasksManager = require('../tasks/manager');

const router = express.Router();

router.post('/', async (req, res, next) => {
  try {
    const { name, description } = req.body;
    if (!name) return res.status(400).json({ error: 'name é obrigatório.' });
    res.status(201).json(await tasksManager.createProject({ name, description }));
  } catch (err) { next(err); }
});

router.get('/', async (req, res, next) => {
  try { res.json(await tasksManager.listProjects()); } catch (err) { next(err); }
});

router.get('/:id/tasks', async (req, res, next) => {
  try { res.json(await tasksManager.listTasks(req.params.id)); } catch (err) { next(err); }
});

module.exports = router;
