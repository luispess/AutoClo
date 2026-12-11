const { test } = require('node:test');
const assert = require('node:assert');
const { isActionAllowed } = require('../src/connectors/permissions');

const baseAgent = { name: 'Claude', permissions: { create: true, modify: true, delete: false, connectors: ['google_drive'] } };

test('bloqueia conector não liberado para o agente', () => {
  const r = isActionAllowed({ agent: baseAgent, task: null, connector: 'github', action: 'read', resourceKey: 'x' });
  assert.equal(r.allowed, false);
});

test('bloqueia delete quando não liberado explicitamente', () => {
  const r = isActionAllowed({ agent: baseAgent, task: null, connector: 'google_drive', action: 'delete', resourceKey: 'x' });
  assert.equal(r.allowed, false);
});

test('permite delete quando liberado explicitamente', () => {
  const agent = { ...baseAgent, permissions: { ...baseAgent.permissions, delete: true } };
  const r = isActionAllowed({ agent, task: null, connector: 'google_drive', action: 'delete', resourceKey: 'x' });
  assert.equal(r.allowed, true);
});

test('respeita o escopo de recurso da tarefa (isolamento entre tarefas/agentes)', () => {
  const task = { resource_scope: [{ connector: 'google_drive', pathPrefix: 'pasta-A/', actions: ['read', 'modify'] }] };
  const dentro = isActionAllowed({ agent: baseAgent, task, connector: 'google_drive', action: 'modify', resourceKey: 'pasta-A/arquivo.txt' });
  const fora = isActionAllowed({ agent: baseAgent, task, connector: 'google_drive', action: 'modify', resourceKey: 'pasta-B/arquivo.txt' });
  assert.equal(dentro.allowed, true);
  assert.equal(fora.allowed, false);
});

test('ação fora da lista de actions do escopo é bloqueada mesmo dentro do pathPrefix', () => {
  const task = { resource_scope: [{ connector: 'google_drive', pathPrefix: 'pasta-A/', actions: ['read'] }] };
  const r = isActionAllowed({ agent: baseAgent, task, connector: 'google_drive', action: 'delete', resourceKey: 'pasta-A/arquivo.txt' });
  assert.equal(r.allowed, false);
});
