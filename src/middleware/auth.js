const { SESSION_COOKIE_NAME, timingSafeEqualStrings, verifySessionValue } = require('../utils/secure');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const UNSAFE_MESSAGE = 'Origem não permitida para esta operação com sessão por cookie.';

function extractBearer(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

function requestOrigin(req) {
  const host = req.get('host');
  if (!host) return '';
  return `${req.protocol}://${host}`;
}

function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  return origin === requestOrigin(req);
}

// Rotas administrativas: aceita Bearer (scripts, testes, bridge) ou o
// cookie de sessão httpOnly emitido por POST /api/auth/session.
//
// Fail-closed: se HUB_API_TOKEN não estiver configurado, a API não abre.
function requireHubToken(req, res, next) {
  const expected = process.env.HUB_API_TOKEN;
  if (!expected) {
    return res.status(503).json({
      error:
        'Servidor sem HUB_API_TOKEN configurado. Por segurança, o acesso à API está bloqueado.',
    });
  }

  const bearer = extractBearer(req);
  if (bearer) {
    if (!timingSafeEqualStrings(bearer, expected)) {
      return res.status(401).json({ error: 'Não autorizado. Token do hub inválido.' });
    }
    req.authMethod = 'bearer';
    return next();
  }

  const cookie = req.cookies?.[SESSION_COOKIE_NAME];
  if (cookie) {
    const session = verifySessionValue(cookie);
    if (session.valid) {
      // Cookies são enviados automaticamente pelo navegador; exigir Origin
      // nas mutações evita CSRF contra a sessão.
      if (!SAFE_METHODS.has(req.method) && !isSameOrigin(req)) {
        return res.status(403).json({ error: UNSAFE_MESSAGE });
      }
      req.authMethod = 'cookie';
      req.session = { issuedAt: session.issuedAt, expiresAt: session.expiresAt };
      return next();
    }
    if (session.reason === 'expired') {
      return res.status(401).json({
        error: 'Sessão expirada. Informe o HUB_API_TOKEN novamente para entrar.',
        code: 'SESSION_EXPIRED',
      });
    }
  }

  return res.status(401).json({
    error:
      'Não autorizado. Inicie uma sessão em /api/auth/session ou envie Authorization: Bearer <HUB_API_TOKEN>.',
    code: 'UNAUTHENTICATED',
  });
}

// Rotas usadas pelo agente local (bridge do computador/celular).
function requireDeviceToken(req, res, next) {
  const expected = process.env.DEVICE_BRIDGE_TOKEN;
  if (!expected) {
    return res.status(503).json({ error: 'DEVICE_BRIDGE_TOKEN não configurado no servidor.' });
  }
  const token = extractBearer(req);
  if (!token || !timingSafeEqualStrings(token, expected)) {
    return res.status(401).json({ error: 'Não autorizado. Envie Authorization: Bearer <DEVICE_BRIDGE_TOKEN>.' });
  }
  next();
}

// Endpoint de avanço automático de execuções (cron/worker externo).
function requireCronSecret(req, res, next) {
  const expected = process.env.CRON_SECRET;
  if (!expected) {
    return res.status(503).json({
      error: 'CRON_SECRET não configurado. O avanço automático de execuções está desligado.',
    });
  }
  const token = extractBearer(req) || req.headers['x-cron-secret'];
  if (!token || !timingSafeEqualStrings(token, expected)) {
    return res.status(401).json({ error: 'Não autorizado. Envie Authorization: Bearer <CRON_SECRET>.' });
  }
  next();
}

module.exports = {
  requireHubToken,
  requireDeviceToken,
  requireCronSecret,
  isSameOrigin,
  extractBearer,
};
