// =====================================================================
// Sessão do painel.
//
// O token do hub não fica mais salvo no localStorage: o navegador troca
// o token por um cookie de sessão httpOnly, assinado com HMAC-SHA256.
// O cookie é stateless (sobrevive a cold starts) e não pode ser lido por
// JavaScript, o que reduz o impacto de XSS/extensões maliciosas.
//
// Rotas:
//   POST   /api/auth/session  { token } -> cria a sessão
//   GET    /api/auth/session            -> diz se há sessão válida
//   DELETE /api/auth/session            -> encerra a sessão
// =====================================================================
const express = require('express');
const { rateLimit } = require('../middleware/rateLimit');
const {
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  createSessionValue,
  verifySessionValue,
  timingSafeEqualStrings,
} = require('../utils/secure');
const { cookieOptions } = require('../auth/cookies');

const router = express.Router();

const loginLimiter = rateLimit({ windowMs: 60_000, max: 10, keyPrefix: 'login' });

router.post('/session', loginLimiter, (req, res) => {
  const expected = process.env.HUB_API_TOKEN;
  if (!expected) {
    return res.status(503).json({
      error: 'HUB_API_TOKEN não configurado no servidor. Acesso bloqueado por segurança.',
    });
  }

  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!token || !timingSafeEqualStrings(token, expected)) {
    return res.status(401).json({ error: 'Token do hub inválido.' });
  }

  let session;
  try {
    session = createSessionValue({ ttlMs: SESSION_TTL_MS });
  } catch (err) {
    return res.status(500).json({ error: `Não foi possível criar a sessão: ${err.message}` });
  }

  res.cookie(SESSION_COOKIE_NAME, session.value, cookieOptions(req, { maxAge: SESSION_TTL_MS }));
  return res.json({
    ok: true,
    authenticated: true,
    method: 'cookie',
    expiresAt: session.expiresAt.toISOString(),
  });
});

router.get('/session', (req, res) => {
  const cookie = req.cookies?.[SESSION_COOKIE_NAME];
  const session = verifySessionValue(cookie);
  res.json({
    authenticated: session.valid,
    reason: session.valid ? null : session.reason,
    expiresAt: session.valid ? new Date(session.expiresAt).toISOString() : null,
  });
});

router.delete('/session', (req, res) => {
  res.clearCookie(SESSION_COOKIE_NAME, cookieOptions(req));
  res.json({ ok: true, authenticated: false });
});

module.exports = router;
