const express = require('express');
const env = require('../config/env');
const { getDbStatus } = require('../db/pool');
const r2 = require('../connectors/r2');
const { getLatestOAuthSession } = require('../oauth/store');
const { getApkInfo } = require('./android');
const { requireHubToken } = require('../middleware/auth');

const router = express.Router();

router.get('/', (_req, res) => {
  res.json({
    ok: true,
    service: 'agent-hub-backend',
    time: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
  });
});

// Diagnóstico autenticado: diz o que está realmente configurado, sem
// expor segredos. A UI usa isso em vez de adivinhar pelo 401.
router.get('/deep', requireHubToken, async (_req, res, next) => {
  try {
    const db = await getDbStatus();
    const storage = r2.getR2Status();
    const githubSession = await getLatestOAuthSession().catch(() => null);
    const apk = getApkInfo();

    const providers = Object.fromEntries(
      Object.entries(env.providers).map(([name, cfg]) => [name, Boolean(cfg.apiKey)])
    );
    const missingProviders = Object.entries(providers)
      .filter(([, configured]) => !configured)
      .map(([name]) => name);

    const checks = {
      database: db,
      storage,
      providers: { configured: providers, missing: missingProviders },
      github: {
        clientId: Boolean(process.env.GITHUB_CLIENT_ID),
        clientSecret: Boolean(process.env.GITHUB_CLIENT_SECRET),
        webhookSecret: Boolean(process.env.GITHUB_WEBHOOK_SECRET),
        personalToken: Boolean(process.env.GITHUB_TOKEN),
        oauthConnected: Boolean(githubSession),
        oauthUser: githubSession?.user?.login || null,
        connectorReady: Boolean(githubSession || process.env.GITHUB_TOKEN),
      },
      googleDrive: {
        clientId: Boolean(env.google.clientId),
        configured: Boolean(env.google.clientId && env.google.clientSecret),
      },
      deviceBridge: { configured: Boolean(process.env.DEVICE_BRIDGE_TOKEN) },
      cron: { configured: Boolean(process.env.CRON_SECRET) },
      sessionSecret: { configured: Boolean(process.env.JWT_SECRET || process.env.TOKEN_ENCRYPTION_KEY || process.env.HUB_API_TOKEN) },
      android: {
        available: apk.available,
        source: apk.source,
      },
    };

    const errors = [];
    const warnings = [];

    if (db.provider === 'memory') {
      errors.push('DATABASE_URL ausente: o banco em memória é volátil e não pode ser usado em produção.');
    } else if (!db.connected) {
      errors.push(`Neon inacessível: ${db.error || 'erro desconhecido'}.`);
    }
    if (missingProviders.length === Object.keys(providers).length) {
      errors.push('Nenhuma chave de provedor de modelo configurada: agentes não conseguem executar.');
    }
    if (!checks.github.connectorReady) {
      warnings.push('GitHub sem credencial: conecte via OAuth ou defina GITHUB_TOKEN.');
    }
    if (!checks.github.webhookSecret) {
      warnings.push('GITHUB_WEBHOOK_SECRET ausente: POST /api/webhooks/github responde 503.');
    }
    if (!checks.googleDrive.configured) {
      warnings.push('GOOGLE_CLIENT_ID/SECRET ausentes: conector Google Drive desligado.');
    }
    if (!checks.deviceBridge.configured) {
      warnings.push('DEVICE_BRIDGE_TOKEN ausente: bridge local/celular desligado.');
    }
    if (!checks.cron.configured) {
      warnings.push('CRON_SECRET ausente: execuções só avançam com o painel aberto.');
    }
    if (!checks.android.available) {
      warnings.push('APK indisponível: defina ANDROID_APK_URL com uma URL estável.');
    }

    const status = errors.length > 0 ? 'error' : warnings.length > 0 ? 'degraded' : 'ok';
    res.json({ ok: status !== 'error', status, checks, errors, warnings });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
