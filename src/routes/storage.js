const express = require('express');
const r2 = require('../connectors/r2');
const { getDbStatus } = require('../db/pool');
const { logAudit } = require('../utils/audit');

const router = express.Router();

// Status do banco Neon e do R2 Object Storage (nunca expõe segredos).
router.get('/status', async (_req, res, next) => {
  try {
    const db = await getDbStatus();
    const storage = r2.getR2Status();
    res.json({ db, r2: storage });
  } catch (err) {
    next(err);
  }
});

// Lista objetos no bucket R2.
router.get('/objects', async (req, res, next) => {
  try {
    const prefix = typeof req.query.prefix === 'string' ? req.query.prefix : '';
    const maxKeys = req.query.maxKeys ? Number(req.query.maxKeys) : 100;
    const result = await r2.listObjects({ prefix, maxKeys });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Lê um objeto do bucket R2 (ou gera URL assinada temporária com ?signed=1).
router.get('/object', async (req, res, next) => {
  try {
    const key = typeof req.query.key === 'string' ? req.query.key : '';
    if (!key) return res.status(400).json({ error: 'Informe ?key=caminho/do/objeto.' });
    if (req.query.signed === '1') {
      return res.json(await r2.getSignedDownloadUrl({ key }));
    }
    const obj = await r2.readObject({ key });
    res.json(obj);
  } catch (err) {
    next(err);
  }
});

// Cria ou sobrescreve um objeto no bucket R2.
router.post('/objects', async (req, res, next) => {
  try {
    const { key, content, contentType, isBase64 } = req.body || {};
    if (!key) return res.status(400).json({ error: 'key é obrigatório.' });
    const result = await r2.putObject({
      key,
      content: content ?? '',
      contentType: contentType || 'text/plain; charset=utf-8',
      isBase64: Boolean(isBase64),
    });
    await logAudit({
      connector: 'r2',
      action: 'create',
      resourceKey: result.key,
      success: true,
      detail: { size: result.size, bucket: result.bucket },
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// Exclui um objeto do bucket R2.
router.delete('/object', async (req, res, next) => {
  try {
    const key = typeof req.query.key === 'string' ? req.query.key : req.body?.key;
    if (!key) return res.status(400).json({ error: 'Informe ?key=caminho/do/objeto.' });
    const result = await r2.deleteObject({ key });
    await logAudit({
      connector: 'r2',
      action: 'delete',
      resourceKey: result.key,
      success: true,
      detail: { bucket: result.bucket },
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
