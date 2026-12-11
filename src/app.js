const express = require('express');
const cors = require('cors');

const { requireHubToken } = require('./middleware/auth');
const { errorHandler } = require('./middleware/errorHandler');

const agentsRoutes = require('./routes/agents');
const skillsRoutes = require('./routes/skills');
const projectsRoutes = require('./routes/projects');
const tasksRoutes = require('./routes/tasks');
const runsRoutes = require('./routes/runs');
const connectorsRoutes = require('./routes/connectors');

function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (req, res) => res.json({ ok: true, service: 'agent-hub-backend' }));

  // Rotas do bridge local têm seu próprio token (DEVICE_BRIDGE_TOKEN), por
  // isso ficam fora do requireHubToken abaixo.
  app.use('/api/device', connectorsRoutes);

  // Todo o resto da API é protegido pelo token do hub (HUB_API_TOKEN).
  app.use('/api/agents', requireHubToken, agentsRoutes);
  app.use('/api/skills', requireHubToken, skillsRoutes);
  app.use('/api/projects', requireHubToken, projectsRoutes);
  app.use('/api/tasks', requireHubToken, tasksRoutes);
  app.use('/api/runs', requireHubToken, runsRoutes);

  app.use((req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
