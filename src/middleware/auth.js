const env = require('../config/env');

// Protege as rotas administrativas/da API principal com um token fixo (Bearer).
// Simples de propósito: o "cliente" aqui é você mesmo (painel, script, app).
function requireHubToken(req, res, next) {
  if (!env.hubApiToken) {
    return res.status(500).json({ error: 'HUB_API_TOKEN não configurado no servidor.' });
  }
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token || token !== env.hubApiToken) {
    return res.status(401).json({ error: 'Não autorizado. Envie Authorization: Bearer <HUB_API_TOKEN>.' });
  }
  next();
}

// Protege as rotas usadas pelo agente local (bridge do computador/celular).
function requireDeviceToken(req, res, next) {
  if (!env.deviceBridgeToken) {
    return res.status(500).json({ error: 'DEVICE_BRIDGE_TOKEN não configurado no servidor.' });
  }
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token || token !== env.deviceBridgeToken) {
    return res.status(401).json({ error: 'Não autorizado. Envie Authorization: Bearer <DEVICE_BRIDGE_TOKEN>.' });
  }
  next();
}

module.exports = { requireHubToken, requireDeviceToken };
