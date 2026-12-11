const { test } = require('node:test');
const assert = require('node:assert');
const r2 = require('../src/connectors/r2');
const { isActionAllowed, CONNECTORS } = require('../src/connectors/permissions');
const { toolsForAgent } = require('../src/providers/tools');
const { getDbStatus } = require('../src/db/pool');

test('normalizeObjectKey valida chaves e bloqueia path traversal', () => {
  assert.equal(r2.normalizeObjectKey('/docs/readme.txt'), 'docs/readme.txt');
  assert.equal(r2.normalizeObjectKey('  assets/logo.png '), 'assets/logo.png');

  assert.throws(() => r2.normalizeObjectKey(''), /inválida/i);
  assert.throws(() => r2.normalizeObjectKey('docs/../secret.txt'), /não pode conter/i);
  assert.throws(() => r2.normalizeObjectKey('./secret.txt'), /não pode conter/i);
  assert.throws(() => r2.normalizeObjectKey('bad\0key.txt'), /inválida/i);
});

test('getR2Status reporta pendências e nunca expõe credenciais', () => {
  const saved = {
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_BUCKET: process.env.R2_BUCKET,
    R2_ENDPOINT: process.env.R2_ENDPOINT,
  };

  try {
    delete process.env.R2_ACCOUNT_ID;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;
    delete process.env.R2_BUCKET;
    delete process.env.R2_ENDPOINT;

    const unconfigured = r2.getR2Status();
    assert.equal(unconfigured.configured, false);
    assert.equal(unconfigured.missing.length, 4);

    process.env.R2_ACCOUNT_ID = 'acct123';
    process.env.R2_ACCESS_KEY_ID = 'ak-secret';
    process.env.R2_SECRET_ACCESS_KEY = 'sk-secret';
    process.env.R2_BUCKET = 'autoclo-files';

    const configured = r2.getR2Status();
    assert.equal(configured.configured, true);
    assert.equal(configured.bucket, 'autoclo-files');
    assert.equal(configured.endpoint, 'https://acct123.r2.cloudflarestorage.com');
    assert.equal('accessKeyId' in configured, false);
    assert.equal('secretAccessKey' in configured, false);
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('conector r2 está registrado nas permissões e na tool file_action', () => {
  assert.equal(CONNECTORS.includes('r2'), true);

  const tools = toolsForAgent([{ allowed_tools: ['file_action'] }]);
  const fileAction = tools.find((t) => t.name === 'file_action');
  assert.ok(fileAction);
  assert.equal(fileAction.input_schema.properties.connector.enum.includes('r2'), true);

  const withoutR2 = { name: 'A1', permissions: { create: true, modify: true, delete: false, connectors: ['github'] } };
  const withR2 = { name: 'A2', permissions: { create: true, modify: true, delete: false, connectors: ['r2'] } };

  assert.equal(isActionAllowed({ agent: withoutR2, task: null, connector: 'r2', action: 'read', resourceKey: 'a.txt' }).allowed, false);
  assert.equal(isActionAllowed({ agent: withR2, task: null, connector: 'r2', action: 'create', resourceKey: 'a.txt' }).allowed, true);
});

test('getDbStatus retorna fallback em memória quando DATABASE_URL não está definida', async () => {
  const prev = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  try {
    const st = await getDbStatus();
    assert.equal(st.provider, 'memory');
    assert.equal(st.configured, false);
    assert.equal(st.connected, true);
  } finally {
    if (prev !== undefined) process.env.DATABASE_URL = prev;
  }
});
