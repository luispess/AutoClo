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
  if (q) url.searchParams.set('q', q);
  url.searchParams.set('pageSize', String(pageSize));
  url.searchParams.set('fields', 'files(id,name,mimeType,parents,modifiedTime,trashed)');
  const res = await fetch(url, { headers: authHeaders(accessToken) });
  if (!res.ok) throw new Error(`Google Drive list falhou: ${res.status} ${await res.text()}`);
  return res.json();
}

async function readFile({ accessToken, fileId }) {
  const res = await fetch(`${BASE}/files/${fileId}?alt=media`, { headers: authHeaders(accessToken) });
  if (!res.ok) throw new Error(`Google Drive read falhou: ${res.status} ${await res.text()}`);
  return res.text();
}

async function createFile({ accessToken, name, mimeType = 'text/plain', content = '', parents = [] }) {
  const metadata = { name, mimeType, parents };
  const boundary = 'agenthub' + Math.random().toString(16).slice(2);
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n${content}\r\n--${boundary}--`;

  const res = await fetch(`${UPLOAD_BASE}/files?uploadType=multipart&fields=id,name`, {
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
  const res = await fetch(`${BASE}/files?fields=id,name`, {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents }),
  });
  if (!res.ok) throw new Error(`Google Drive createFolder falhou: ${res.status} ${await res.text()}`);
  return res.json();
}

async function modifyFile({ accessToken, fileId, content, mimeType = 'text/plain' }) {
  const res = await fetch(`${UPLOAD_BASE}/files/${fileId}?uploadType=media`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': mimeType },
    body: content,
  });
  if (!res.ok) throw new Error(`Google Drive modify falhou: ${res.status} ${await res.text()}`);
  return res.json();
}

// Por padrão vai para a lixeira (reversível por 30 dias), nunca delete permanente direto.
async function trashFile({ accessToken, fileId }) {
  const res = await fetch(`${BASE}/files/${fileId}`, {
    method: 'PATCH',
    headers: authHeaders(accessToken),
    body: JSON.stringify({ trashed: true }),
  });
  if (!res.ok) throw new Error(`Google Drive trash falhou: ${res.status} ${await res.text()}`);
  return res.json();
}

module.exports = { listFiles, readFile, createFile, createFolder, modifyFile, trashFile };
