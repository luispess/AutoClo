const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const {
  createSessionValue,
  verifySessionValue,
  encryptSecret,
  decryptSecret,
  timingSafeEqualStrings,
} = require('../src/utils/secure');
const { createApp } = require('../src/app');

process.env.HUB_API_TOKEN = 'test-hub-token';
process.env.JWT_SECRET = 'test-jwt-secret';

async function withServer(fn) {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    return await fn(base);
  } finally {
    server.close();
  }
}

function cookieFrom(res) {
  const raw = res.headers.get('set-cookie') || '';
  const first = raw.split(';')[0];
  return first.includes('=') ? first : '';
}

test('sessão assinada: roundtrip, adulteração e expiração', () => {
  const session = createSessionValue({ ttlMs: 60_000 });
  assert.equal(verifySessionValue(session.value).valid, true);

  const tampered = session.value.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a'));
  assert.equal(verifySessionValue(tampered).valid, false);

  const old = createSessionValue({ ttlMs: 1 });
  assert.equal(verifySessionValue(old.value, { ttlMs: 0, now: Date.now() + 10 }).reason, 'expired');
});

test('tokens OAuth são criptografados com AES-256-GCM e detectam adulteração', () => {
  const secret = 'gho_example_token_123';
  const encrypted = encryptSecret(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(decryptSecret(encrypted), secret);

  const parts = encrypted.split('.');
  parts[3] = Buffer.from('tampered').toString('base64url');
  assert.throws(() => decryptSecret(parts.join('.')));
});

test('comparação de tokens é timing-safe e aceita apenas igualdade exata', () => {
  assert.equal(timingSafeEqualStrings('abc', 'abc'), true);
  assert.equal(timingSafeEqualStrings('abc', 'abd'), false);
  assert.equal(timingSafeEqualStrings('abc', 'abcdef'), false);
  assert.equal(timingSafeEqualStrings(undefined, ''), false);
  assert.equal(timingSafeEqualStrings('', ''), true);
});

test('login troca o token por cookie httpOnly; mutação exige Origin', async () => {
  await withServer(async (base) => {
    const wrong = await fetch(`${base}/api/auth/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'errado' }),
    });
    assert.equal(wrong.status, 401);

    const login = await fetch(`${base}/api/auth/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'test-hub-token' }),
    });
    assert.equal(login.status, 200);
    const setCookie = login.headers.get('set-cookie') || '';
    assert.match(setCookie, /hub_session=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);
    assert.equal(setCookie.includes('test-hub-token'), false);

    const cookie = cookieFrom(login);
    assert.ok(cookie);

    const status = await fetch(`${base}/api/auth/session`, { headers: { Cookie: cookie } });
    assert.equal((await status.json()).authenticated, true);

    const agents = await fetch(`${base}/api/agents`, { headers: { Cookie: cookie } });
    assert.equal(agents.status, 200);

    // Cookie é enviado automaticamente pelo navegador: POST sem Origin = CSRF.
    const noOrigin = await fetch(`${base}/api/projects`, {
      method: 'POST',
      headers: { Cookie: cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'x' }),
    });
    assert.equal(noOrigin.status, 403);

    const sameOrigin = await fetch(`${base}/api/projects`, {
      method: 'POST',
      headers: { Cookie: cookie, Origin: base, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'projeto-csrf-ok' }),
    });
    assert.equal(sameOrigin.status, 201);

    const logout = await fetch(`${base}/api/auth/session`, {
      method: 'DELETE',
      headers: { Cookie: cookie },
    });
    assert.equal(logout.status, 200);
    // O servidor manda o navegador apagar o cookie. Sem cookie, a API fecha.
    assert.match(logout.headers.get('set-cookie') || '', /hub_session=;/);

    const after = await fetch(`${base}/api/agents`);
    assert.equal(after.status, 401);
  });
});

test('Bearer continua funcionando para scripts e agentes locais', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/agents`, {
      headers: { Authorization: 'Bearer test-hub-token' },
    });
    assert.equal(res.status, 200);

    const bad = await fetch(`${base}/api/agents`, {
      headers: { Authorization: 'Bearer outro' },
    });
    assert.equal(bad.status, 401);
  });
});

test('health/deep exige autenticação e não expõe segredos', async () => {
  await withServer(async (base) => {
    const anon = await fetch(`${base}/api/health/deep`);
    assert.equal(anon.status, 401);

    const res = await fetch(`${base}/api/health/deep`, {
      headers: { Authorization: 'Bearer test-hub-token' },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.checks.database.provider, 'memory');
    assert.equal(body.ok, false);
    const text = JSON.stringify(body);
    assert.equal(text.includes('accessKeyId'), false);
    assert.equal(text.includes('secretAccessKey'), false);
    assert.equal(text.includes('test-hub-token'), false);
  });
});
