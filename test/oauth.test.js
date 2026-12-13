const { test } = require('node:test');
const assert = require('node:assert');

process.env.JWT_SECRET = 'oauth-test-secret';
process.env.TOKEN_ENCRYPTION_KEY = 'oauth-test-encryption';

const store = require('../src/oauth/store');

test('sessão OAuth é persistida, recuperável e removível', async () => {
  store._resetMemoryStore();
  const created = await store.saveOAuthSession({
    accessToken: 'gho_token_exemplo',
    user: { login: 'luispess' },
    ttlMs: 60_000,
  });
  assert.ok(created.id);

  const session = await store.getOAuthSession(created.id);
  assert.equal(session.accessToken, 'gho_token_exemplo');
  assert.equal(session.user.login, 'luispess');

  const latest = await store.getLatestOAuthSession();
  assert.equal(latest.id, created.id);

  await store.deleteOAuthSession(created.id);
  assert.equal(await store.getOAuthSession(created.id), null);
});

test('sessão OAuth expirada não é retornada', async () => {
  store._resetMemoryStore();
  const created = await store.saveOAuthSession({
    accessToken: 'gho_curto',
    ttlMs: -1,
  });
  assert.equal(await store.getOAuthSession(created.id), null);
  assert.equal(await store.getLatestOAuthSession(), null);
});
