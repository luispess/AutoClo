const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');

const { requireHubToken } = require('./middleware/auth');
const { errorHandler } = require('./middleware/errorHandler');
const { query } = require('./db/pool');
const { getExpectedOrigins } = require('./auth/githubOAuth');

const agentsRoutes = require('./routes/agents');
const skillsRoutes = require('./routes/skills');
const projectsRoutes = require('./routes/projects');
const tasksRoutes = require('./routes/tasks');
const runsRoutes = require('./routes/runs');
const connectorsRoutes = require('./routes/connectors');
const githubAuthRoutes = require('./routes/githubAuth');
const sessionRoutes = require('./routes/session');
const healthRoutes = require('./routes/health');
const cronRoutes = require('./routes/cron');
const { router: webhooksRoutes } = require('./routes/webhooks');
const storageRoutes = require('./routes/storage');
const driveRoutes = require('./routes/drive');
const { router: androidRoutes } = require('./routes/android');

function createApp() {
  const app = express();
  app.disable('x-powered-by');

  // Confia no proxy reverso (Nginx / Vercel) para cookies Secure com SameSite=None.
  app.set('trust proxy', 1);

  const allowedOrigins = getExpectedOrigins();
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.has(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
    })
  );

  // Captura rawBody para validação criptográfica HMAC SHA-256 dos webhooks do GitHub.
  app.use(
    express.json({
      limit: '5mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );
  app.use(cookieParser());

  // Health público mínimo + diagnóstico autenticado em /api/health/deep.
  app.use('/api/health', healthRoutes);

  // Sessão do painel (cookie httpOnly) e OAuth do GitHub.
  app.use('/api/auth', sessionRoutes);
  app.use('/api/auth', githubAuthRoutes);

  // Worker acionado por cron externo (CRON_SECRET).
  app.use('/api/cron', cronRoutes);

  // Webhooks do GitHub (/api/webhooks/github e /api/webhooks/github/events)
  app.use('/api/webhooks', webhooksRoutes);

  // Download e status do APK Android compilado (/api/android/apk)
  app.use('/api/android', androidRoutes);

  // Rotas do bridge local têm seu próprio token (DEVICE_BRIDGE_TOKEN), por
  // isso ficam fora do requireHubToken abaixo.
  app.use('/api/device', connectorsRoutes);

  // Todo o resto da API é protegido pelo token do hub (HUB_API_TOKEN).
  app.use('/api/agents', requireHubToken, agentsRoutes);
  app.use('/api/skills', requireHubToken, skillsRoutes);
  app.use('/api/projects', requireHubToken, projectsRoutes);
  app.use('/api/tasks', requireHubToken, tasksRoutes);
  app.use('/api/runs', requireHubToken, runsRoutes);
  app.use('/api/storage', requireHubToken, storageRoutes);
  app.use('/api/drive', requireHubToken, driveRoutes);
  app.get('/api/device-jobs', requireHubToken, async (req, res, next) => {
    try {
      const { rows } = await query('SELECT * FROM device_jobs ORDER BY created_at DESC LIMIT 50');
      res.json(rows);
    } catch (err) {
      next(err);
    }
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

  const distDir = path.join(__dirname, '..', 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
