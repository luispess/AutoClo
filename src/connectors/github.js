// =====================================================================
// Conector do GitHub via API REST (token pessoal em GITHUB_TOKEN ou
// um token passado por chamada, se você quiser usar tokens por agente).
// =====================================================================

const BASE = 'https://api.github.com';

function headers(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

async function getFile({ token, owner, repo, path, ref }) {
  const url = new URL(`${BASE}/repos/${owner}/${repo}/contents/${path}`);
  if (ref) url.searchParams.set('ref', ref);
  const res = await fetch(url, { headers: headers(token) });
  if (!res.ok) throw new Error(`GitHub getFile falhou: ${res.status} ${await res.text()}`);
  const data = await res.json();
  return { ...data, decodedContent: data.content ? Buffer.from(data.content, 'base64').toString('utf8') : null };
}

// Cria OU atualiza um arquivo (a API do GitHub usa o mesmo endpoint; se existir,
// é preciso enviar o `sha` atual do arquivo para "modificar").
async function putFile({ token, owner, repo, path, content, message, branch, sha }) {
  const res = await fetch(`${BASE}/repos/${owner}/${repo}/contents/${path}`, {
    method: 'PUT',
    headers: headers(token),
    body: JSON.stringify({
      message,
      content: Buffer.from(content, 'utf8').toString('base64'),
      branch,
      sha, // obrigatório quando o arquivo já existe (modificação)
    }),
  });
  if (!res.ok) throw new Error(`GitHub putFile falhou: ${res.status} ${await res.text()}`);
  return res.json();
}

async function deleteFile({ token, owner, repo, path, message, branch, sha }) {
  const res = await fetch(`${BASE}/repos/${owner}/${repo}/contents/${path}`, {
    method: 'DELETE',
    headers: headers(token),
    body: JSON.stringify({ message, branch, sha }),
  });
  if (!res.ok) throw new Error(`GitHub deleteFile falhou: ${res.status} ${await res.text()}`);
  return res.json();
}

async function createBranch({ token, owner, repo, branch, fromRef = 'heads/main' }) {
  const refRes = await fetch(`${BASE}/repos/${owner}/${repo}/git/ref/${fromRef}`, { headers: headers(token) });
  if (!refRes.ok) throw new Error(`GitHub createBranch (ref) falhou: ${refRes.status} ${await refRes.text()}`);
  const ref = await refRes.json();
  const res = await fetch(`${BASE}/repos/${owner}/${repo}/git/refs`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: ref.object.sha }),
  });
  if (!res.ok) throw new Error(`GitHub createBranch falhou: ${res.status} ${await res.text()}`);
  return res.json();
}

async function openPullRequest({ token, owner, repo, title, head, base = 'main', body }) {
  const res = await fetch(`${BASE}/repos/${owner}/${repo}/pulls`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ title, head, base, body }),
  });
  if (!res.ok) throw new Error(`GitHub openPullRequest falhou: ${res.status} ${await res.text()}`);
  return res.json();
}

module.exports = { getFile, putFile, deleteFile, createBranch, openPullRequest };
