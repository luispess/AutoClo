const { test } = require('node:test');
const assert = require('node:assert');
const { resolveProvider, VALID_PROVIDERS } = require('../src/providers');

test('lista exatamente os 5 provedores configurados sem anthropic', () => {
  assert.deepEqual(VALID_PROVIDERS, ['grok', 'gemini', 'deepseek', 'cloudflare_workers', 'openrouter']);
  assert.equal(VALID_PROVIDERS.includes('anthropic'), false);
});

test('rejeita anthropic como provedor', () => {
  assert.throws(() => resolveProvider({ provider: 'anthropic', model: 'claude-sonnet-4-5-20250929' }), /Provedor desconhecido/);
});

test('resolve todos os 5 provedores suportados', () => {
  for (const provider of VALID_PROVIDERS) {
    const resolved = resolveProvider({ provider, model: 'test-model' });
    assert.ok(resolved.adapter);
    assert.equal(typeof resolved.call, 'function');
    assert.equal(typeof resolved.adapter.toolResultsMessage, 'function');
  }
});
