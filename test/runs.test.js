const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');

process.env.HUB_API_TOKEN = 'test-hub-token';
process.env.JWT_SECRET = 'test-jwt-secret';

const { createApp } = require('../src/app');

async function withServer(fn) {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const headers = { Authorization: 'Bearer test-hub-token', 'content-type': 'application/json' };
  const request = async (path, options = {}) => {
    const res = await fetch(`${base}${path}`, { ...options, headers: { ...headers, ...(options.headers || {}) } });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  try {
    return await fn({ request });
  } finally {
    server.close();
  }
}

test('run é idempotente por tarefa, listável, cancelável e sobrevive a reload', async () => {
  await withServer(async ({ request }) => {
    const agent = await request('/api/agents', {
      method: 'POST',
      body: JSON.stringify({
        name: `agente-run-${Date.now()}`,
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        systemPrompt: 'teste',
        permissions: { create: true, modify: true, delete: false, connectors: [] },
      }),
    });
    assert.equal(agent.status, 201, JSON.stringify(agent.body));

    const project = await request('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ name: `projeto-run-${Date.now()}` }),
    });
    assert.equal(project.status, 201);

    const task = await request('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        projectId: project.body.id,
        agentId: agent.body.id,
        title: 'Tarefa de teste',
        instructions: 'Faça algo',
      }),
    });
    assert.equal(task.status, 201, JSON.stringify(task.body));

    const first = await request('/api/runs', {
      method: 'POST',
      body: JSON.stringify({ taskId: task.body.id }),
    });
    assert.equal(first.status, 201);
    assert.equal(first.body.status, 'running');

    // Dois cliques/duas abas não criam dois runs concorrentes.
    const second = await request('/api/runs', {
      method: 'POST',
      body: JSON.stringify({ taskId: task.body.id }),
    });
    assert.equal(second.status, 201);
    assert.equal(second.body.id, first.body.id);

    const list = await request(`/api/runs?taskId=${task.body.id}`);
    assert.equal(list.status, 200);
    assert.equal(list.body.length, 1);
    assert.equal(list.body[0].id, first.body.id);
    assert.equal(list.body[0].messages, undefined); // lista é leve

    const full = await request(`/api/runs/${first.body.id}`);
    assert.equal(full.status, 200);
    assert.equal(Array.isArray(full.body.messages), true);
    assert.match(full.body.messages[0].content[0].text, /Faça algo/);

    const cancelled = await request(`/api/runs/${first.body.id}/cancel`, { method: 'POST' });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.status, 'cancelled');

    const taskAfter = await request(`/api/tasks/${task.body.id}`);
    assert.equal(taskAfter.body.status, 'pending');

    const again = await request(`/api/runs/${first.body.id}/cancel`, { method: 'POST' });
    assert.equal(again.status, 409);

    // Depois de cancelar, uma nova execução é permitida.
    const third = await request('/api/runs', {
      method: 'POST',
      body: JSON.stringify({ taskId: task.body.id }),
    });
    assert.equal(third.status, 201);
    assert.notEqual(third.body.id, first.body.id);

    const history = await request(`/api/runs?taskId=${task.body.id}`);
    assert.equal(history.body.length, 2);
  });
});

test('cron exige CRON_SECRET e não abre sem configuração', async () => {
  const prev = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  try {
    await withServer(async ({ request }) => {
      const res = await request('/api/cron/advance', { method: 'POST' });
      assert.equal(res.status, 503);
    });
  } finally {
    if (prev !== undefined) process.env.CRON_SECRET = prev;
  }
});

test('cron autenticado responde mesmo sem runs pendentes', async () => {
  process.env.CRON_SECRET = 'cron-secret-test';
  try {
    await withServer(async ({ request }) => {
      const res = await request('/api/cron/advance', {
        method: 'POST',
        headers: { Authorization: 'Bearer cron-secret-test' },
      });
      assert.equal(res.status, 200);
      assert.equal(res.body.ok, true);
      assert.ok(Array.isArray(res.body.advanced));
    });
  } finally {
    delete process.env.CRON_SECRET;
  }
});
