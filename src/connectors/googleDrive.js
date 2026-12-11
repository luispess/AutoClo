// =====================================================================
// Conector do Google Drive via API REST do Google, usando um access
// token OAuth2 já obtido (fluxo de autorização fica fora do escopo
// deste arquivo — veja README.md "Conectando o Google Drive").
// =====================================================================

const BASE = 'https://www.googleapis.com/drive/v3';
const UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

function authHeaders(accessToken) {
  return { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };
}

async function listFiles({ accessToken, query: q, pageSize = 25 }) {
  const url = new URL(`${BASE}/files`);
  url.searchParams.set('q', q || 'trashed = false');
  url.searchParams.set('pageSize', String(pageSize));
  url.searchParams.set('orderBy', 'modifiedTime desc');
  url.searchParams.set('fields', 'files(id,name,mimeType,size,parents,modifiedTime,trashed,webViewLink)');
  const res = await fetch(url, { headers: authHeaders(accessToken) });
  if (!res.ok) throw new Error(`Google Drive list falhou: ${res.status} ${await res.text()}`);
  return res.json();
}

async function readFile({ accessToken, fileId }) {
  const safeId = encodeURIComponent(String(fileId));
  const metaRes = await fetch(`${BASE}/files/${safeId}?fields=id,name,mimeType,size,modifiedTime,webViewLink`, {
    headers: authHeaders(accessToken),
  });
  if (!metaRes.ok) throw new Error(`Google Drive metadata falhou: ${metaRes.status} ${await metaRes.text()}`);
  const meta = await metaRes.json();

  if (meta.mimeType && meta.mimeType.startsWith('application/vnd.google-apps.')) {
    const exportMime = meta.mimeType === 'application/vnd.google-apps.spreadsheet' ? 'text/csv' : 'text/plain';
    const exportRes = await fetch(
      `${BASE}/files/${safeId}/export?mimeType=${encodeURIComponent(exportMime)}`,
      { headers: authHeaders(accessToken) }
    );
    if (!exportRes.ok) {
      throw new Error(`Google Drive export falhou: ${exportRes.status} ${await exportRes.text()}`);
    }
    return exportRes.text();
  }

  const res = await fetch(`${BASE}/files/${safeId}?alt=media`, { headers: authHeaders(accessToken) });
  if (!res.ok) throw new Error(`Google Drive read falhou: ${res.status} ${await res.text()}`);
  return res.text();
}

async function createFile({ accessToken, name, mimeType = 'text/plain', content = '', parents = [] }) {
  const metadata = { name, mimeType, parents };
  const boundary = 'agenthub' + Math.random().toString(16).slice(2);
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n${content}\r\n--${boundary}--`;

  const res = await fetch(`${UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  if (!res.ok) throw new Error(`Google Drive create falhou: ${res.status} ${await res.text()}`);
  return res.json();
}

async function createFolder({ accessToken, name, parents = [] }) {
  const res = await fetch(`${BASE}/files?fields=id,name,mimeType,modifiedTime,webViewLink`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents }),
  });
  if (!res.ok) throw new Error(`Google Drive createFolder falhou: ${res.status} ${await res.text()}`);
  return res.json();
}

async function modifyFile({ accessToken, fileId, content, mimeType = 'text/plain' }) {
  const safeId = encodeURIComponent(String(fileId));
  const res = await fetch(`${UPLOAD_BASE}/files/${safeId}?uploadType=media`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': mimeType },
    body: content,
  });
  if (!res.ok) throw new Error(`Google Drive modify falhou: ${res.status} ${await res.text()}`);
  return res.json();
}

// Por padrão vai para a lixeira (reversível por 30 dias), nunca delete permanente direto.
async function trashFile({ accessToken, fileId }) {
  const safeId = encodeURIComponent(String(fileId));
  const res = await fetch(`${BASE}/files/${safeId}`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: JSON.stringify({ trashed: true }),
  });
  if (!res.ok) throw new Error(`Google Drive trash falhou: ${res.status} ${await res.text()}`);
  return res.json();
}

module.exports = { listFiles, readFile, createFile, createFolder, modifyFile, trashFile };
