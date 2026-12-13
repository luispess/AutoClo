const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('../src/app');

test('src/auth/googleDriveAuth.js declara os 13 escopos solicitados e cache em memória', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'auth', 'googleDriveAuth.js'), 'utf8');
  const expectedScopes = [
    'https://www.googleapis.com/auth/drive',
    'https://www.googleapis.com/auth/drive.activity',
    'https://www.googleapis.com/auth/drive.activity.readonly',
    'https://www.googleapis.com/auth/drive.appdata',
    'https://www.googleapis.com/auth/drive.apps.readonly',
    'https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/drive.install',
    'https://www.googleapis.com/auth/drive.meet.readonly',
    'https://www.googleapis.com/auth/drive.metadata',
    'https://www.googleapis.com/auth/drive.metadata.readonly',
    'https://www.googleapis.com/auth/drive.photos.readonly',
    'https://www.googleapis.com/auth/drive.readonly',
    'https://www.googleapis.com/auth/drive.scripts',
  ];
  for (const s of expectedScopes) {
    assert.equal(src.includes(`'${s}'`), true, `Escopo ausente: ${s}`);
  }
  assert.equal(src.includes('localStorage.'), false);
  assert.equal(src.includes('sessionStorage.'), false);
});

test('API é fail-closed quando HUB_API_TOKEN não está configurado', async () => {
  const prev = process.env.HUB_API_TOKEN;
  delete process.env.HUB_API_TOKEN;
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const res = await fetch(`${base}/api/drive/files`);
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.match(body.error, /HUB_API_TOKEN/);

    const agents = await fetch(`${base}/api/agents`);
    assert.equal(agents.status, 503);
  } finally {
    server.close();
    if (prev !== undefined) process.env.HUB_API_TOKEN = prev;
  }
});

test('rotas /api/drive exigem token Google válido e validam payload', async () => {
  const savedHubToken = process.env.HUB_API_TOKEN;
  process.env.HUB_API_TOKEN = 'hub-token-for-test';
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const auth = { Authorization: 'Bearer hub-token-for-test' };

  try {
    const missingToken = await fetch(`${base}/api/drive/files`, { headers: auth });
    assert.equal(missingToken.status, 401);

    const shortToken = await fetch(`${base}/api/drive/files`, {
      headers: { ...auth, 'X-Google-Access-Token': 'abc' },
    });
    assert.equal(shortToken.status, 401);

    const missingName = await fetch(`${base}/api/drive/files`, {
      method: 'POST',
      headers: {
        ...auth,
        'content-type': 'application/json',
        'X-Google-Access-Token': 'ya29.valid_looking_test_token_123456',
      },
      body: JSON.stringify({ content: 'hello' }),
    });
    assert.equal(missingName.status, 400);
  } finally {
    server.close();
    if (savedHubToken !== undefined) process.env.HUB_API_TOKEN = savedHubToken;
    else delete process.env.HUB_API_TOKEN;
  }
});
