const express = require('express');
const googleDrive = require('../connectors/googleDrive');
const { logAudit } = require('../utils/audit');

const router = express.Router();

function extractGoogleToken(req) {
  const headerToken = req.headers['x-google-access-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  if (!process.env.HUB_API_TOKEN) {
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) {
      return auth.slice(7).trim();
    }
  }
  return '';
}

function requireGoogleToken(req, res, next) {
  const token = extractGoogleToken(req);
  if (!token || token.length < 16 || /\s/.test(token)) {
    return res.status(401).json({
      error: 'Autenticação com o Google Drive necessária. Clique em "Sign in with Google".',
    });
  }
  req.googleAccessToken = token;
  return next();
}

router.use(requireGoogleToken);

// Valida o token OAuth com a API do Google Drive e retorna o perfil básico.
router.get('/about', async (req, res, next) => {
  try {
    const r = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress,photoLink)', {
      headers: { Authorization: `Bearer ${req.googleAccessToken}` },
    });
    if (r.status === 401) {
      return res.status(401).json({ error: 'Token do Google Drive expirado ou inválido. Faça login novamente.' });
    }
    if (!r.ok) {
      throw new Error(`Google Drive about falhou: ${r.status} ${await r.text()}`);
    }
    res.json(await r.json());
  } catch (err) {
    next(err);
  }
});

// Lista arquivos do Google Drive.
router.get('/files', async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const pageSize = req.query.pageSize ? Math.min(Math.max(Number(req.query.pageSize) || 25, 1), 100) : 25;
    let query = 'trashed = false';
    if (search) {
      const escaped = search.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      query = `trashed = false and name contains '${escaped}'`;
    }
    const data = await googleDrive.listFiles({
      accessToken: req.googleAccessToken,
      query,
      pageSize,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// Lê o conteúdo de um arquivo (ou exporta texto/CSV para Google Docs/Sheets).
router.get('/files/:fileId', async (req, res, next) => {
  try {
    const content = await googleDrive.readFile({
      accessToken: req.googleAccessToken,
      fileId: req.params.fileId,
    });
    res.json({ fileId: req.params.fileId, content });
  } catch (err) {
    next(err);
  }
});

// Cria arquivo ou pasta no Google Drive.
router.post('/files', async (req, res, next) => {
  try {
    const { name, mimeType, content, parents, isFolder } = req.body || {};
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'name é obrigatório.' });
    }
    const created = isFolder
      ? await googleDrive.createFolder({
          accessToken: req.googleAccessToken,
          name: name.trim(),
          parents: Array.isArray(parents) ? parents : [],
        })
      : await googleDrive.createFile({
          accessToken: req.googleAccessToken,
          name: name.trim(),
          mimeType: mimeType || 'text/plain',
          content: content ?? '',
          parents: Array.isArray(parents) ? parents : [],
        });

    await logAudit({
      connector: 'google_drive',
      action: 'create',
      resourceKey: created.id || name.trim(),
      success: true,
      detail: { name: created.name, isFolder: Boolean(isFolder) },
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

// Atualiza o conteúdo de um arquivo existente no Google Drive.
router.patch('/files/:fileId', async (req, res, next) => {
  try {
    const { content, mimeType } = req.body || {};
    if (content === undefined) {
      return res.status(400).json({ error: 'content é obrigatório para atualização.' });
    }
    const updated = await googleDrive.modifyFile({
      accessToken: req.googleAccessToken,
      fileId: req.params.fileId,
      content: String(content),
      mimeType: mimeType || 'text/plain',
    });
    await logAudit({
      connector: 'google_drive',
      action: 'modify',
      resourceKey: req.params.fileId,
      success: true,
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// Move arquivo para a lixeira do Google Drive (reversível por 30 dias).
router.delete('/files/:fileId', async (req, res, next) => {
  try {
    const trashed = await googleDrive.trashFile({
      accessToken: req.googleAccessToken,
      fileId: req.params.fileId,
    });
    await logAudit({
      connector: 'google_drive',
      action: 'delete',
      resourceKey: req.params.fileId,
      success: true,
    });
    res.json(trashed);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.extractGoogleToken = extractGoogleToken;
