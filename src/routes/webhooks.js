const crypto = require('node:crypto');
const express = require('express');
const { query } = require('../db/pool');
const { logAudit } = require('../utils/audit');
const { requireHubToken } = require('../middleware/auth');

const router = express.Router();

function verifyGithubSignature(rawBody, signatureHeader, secret) {
  if (!secret || !signatureHeader || !rawBody) return false;
  if (typeof signatureHeader !== 'string' || !signatureHeader.startsWith('sha256=')) return false;

  const expected =
    'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(signatureHeader, 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function summarizeGithubEvent(event, payload) {
  const repo = payload?.repository?.full_name || 'repositório';
  const sender = payload?.sender?.login ? `@${payload.sender.login}` : 'GitHub';

  switch (event) {
    case 'ping':
      return `ping recebido (${payload?.zen || 'webhook ativo'})`;
    case 'push': {
      const branch = String(payload?.ref || '').replace(/^refs\/heads\//, '') || 'branch';
      const count = Array.isArray(payload?.commits) ? payload.commits.length : 0;
      return `${sender} enviou ${count} commit(s) em ${repo} (${branch})`;
    }
    case 'pull_request':
      return `${sender} ${payload?.action || 'atualizou'} PR #${payload?.number || ''} em ${repo}`;
    case 'issues':
      return `${sender} ${payload?.action || 'atualizou'} issue #${payload?.issue?.number || ''} em ${repo}`;
    case 'issue_comment':
      return `${sender} comentou na issue/PR #${payload?.issue?.number || ''} em ${repo}`;
    case 'installation':
    case 'installation_repositories':
      return `${sender} executou ${event} (${payload?.action || 'ok'})`;
    default:
      return `${event}${payload?.action ? ` (${payload.action})` : ''} em ${repo} por ${sender}`;
  }
}

// Endpoint informativo para verificar se a URL do Webhook está online e ativa.
router.get('/github', (_req, res) => {
  res.json({
    ok: true,
    endpoint: '/api/webhooks/github',
    signatureHeader: 'X-Hub-Signature-256',
    configured: Boolean(process.env['GITHUB_WEBHOOK_SECRET']),
    supportedEvents: [
      'ping',
      'push',
      'pull_request',
      'issues',
      'issue_comment',
      'installation',
      'installation_repositories',
    ],
  });
});

// Recebe eventos do GitHub App / Repositório com validação HMAC SHA-256 obrigatória.
router.post('/github', async (req, res, next) => {
  try {
    const secret = process.env['GITHUB_WEBHOOK_SECRET'];
    if (!secret) {
      return res.status(503).json({
        error:
          'GITHUB_WEBHOOK_SECRET não configurado no servidor. Configure o segredo no GitHub App e nas variáveis de ambiente para ativar os webhooks.',
      });
    }

    const signature = req.headers['x-hub-signature-256'];
    const rawBody = req.rawBody;
    if (!verifyGithubSignature(rawBody, signature, secret)) {
      return res.status(401).json({
        error: 'Assinatura X-Hub-Signature-256 inválida ou ausente.',
      });
    }

    const event = String(req.headers['x-github-event'] || 'unknown');
    const deliveryId = String(req.headers['x-github-delivery'] || crypto.randomUUID());
    const payload = req.body && typeof req.body === 'object' ? req.body : {};
    const action = payload.action ? String(payload.action) : null;
    const repository = payload.repository?.full_name ? String(payload.repository.full_name) : null;
    const sender = payload.sender?.login ? String(payload.sender.login) : null;
    const summary = summarizeGithubEvent(event, payload);

    const { rows } = await query(
      `INSERT INTO webhook_events (delivery_id, event, action, repository, sender, summary, payload)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, delivery_id, event, action, repository, sender, summary, created_at`,
      [deliveryId, event, action, repository, sender, summary, JSON.stringify(payload)]
    );

    await logAudit({
      connector: 'github',
      action: 'read',
      resourceKey: repository || `webhook:${event}`,
      success: true,
      detail: { deliveryId, event, action, sender },
    });

    res.status(200).json({
      ok: true,
      received: rows[0],
    });
  } catch (err) {
    next(err);
  }
});

// Lista os últimos eventos de webhook recebidos (protegido pelo HUB_API_TOKEN).
router.get('/github/events', requireHubToken, async (_req, res, next) => {
  try {
    const { rows } = await query(
      'SELECT id, delivery_id, event, action, repository, sender, summary, created_at FROM webhook_events ORDER BY created_at DESC LIMIT 50'
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

module.exports = { router, verifyGithubSignature, summarizeGithubEvent };
