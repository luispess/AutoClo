const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');

// Provedor OpenAI-compatível falso: permite testar o motor de ponta a
// ponta sem chamar APIs pagas.
function startFakeProvider() {
  let calls = 0;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      calls++;
      res.setHeader('content-type', 'application/json');
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: `call-${calls}`,
                    type: 'function',
                    function: {
                      name: 'finish_task',
                      arguments: JSON.stringify({ status: 'done', summary: 'concluído pelo teste' }),
                    },
                  },
                ],
              },
              finish_reason: 'tool_calls',
            },
          ],
        })
      );
    });
  });
  return {
    server,
    get calls() {
      return calls;
    },
  };
}

test('motor executa até finish_task, persiste estado e não repete passo concluído', async () => {
  const fake = startFakeProvider();
  await new Promise((resolve) => fake.server.listen(0, '127.0.0.1', resolve));
  const { port: fakePort } = fake.server.address();

  process.env.HUB_API_TOKEN = 'test-hub-token';
  process.env.JWT_SECRET = 'test-jwt-secret';
  process.env.GROK_API_KEY = 'test-key';
  process.env.GROK_BASE_URL = `http://127.0.0.1:${fakePort}`;

  // Requer depois de configurar o provedor: env.js lê as variáveis no load.
  const { createApp } = require('../src/app');
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const headers = { Authorization: 'Bearer test-hub-token', 'content-type': 'application/json' };
  const request = async (path, options = {}) => {
    const res = await fetch(`${base}${path}`, {
      ...options,
      headers: { ...headers, ...(options.headers || {}) },
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };

  try {
    const agent = await request('/api/agents', {
      method: 'POST',
      body: JSON.stringify({
        name: `fake-grok-${Date.now()}`,
        provider: 'grok',
        model: 'grok-test',
        systemPrompt: 'teste',
        permissions: { create: true, modify: true, delete: false, connectors: [] },
      }),
    });
    assert.equal(agent.status, 201, JSON.stringify(agent.body));

    const project = await request('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ name: `p-${Date.now()}` }),
    });

    const task = await request('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        projectId: project.body.id,
        agentId: agent.body.id,
        title: 'Executar',
        instructions: 'Conclua a tarefa',
      }),
    });

    const created = await request('/api/runs', {
      method: 'POST',
      body: JSON.stringify({ taskId: task.body.id }),
    });
    assert.equal(created.status, 201);

    const stepped = await request(`/api/runs/${created.body.id}/step`, { method: 'POST' });
    assert.equal(stepped.status, 200, JSON.stringify(stepped.body));
    assert.equal(stepped.body.status, 'done');
    assert.equal(stepped.body.result.summary, 'concluído pelo teste');
    assert.equal(stepped.body.step_count, 1);
    assert.equal(stepped.body.messages.length, 2);
    assert.equal(stepped.body.messages[1].role, 'assistant');
    assert.equal(fake.calls, 1);

    // Chamar de novo depois de 'done' não chama o provedor nem duplica estado.
    const again = await request(`/api/runs/${created.body.id}/step`, { method: 'POST' });
    assert.equal(again.status, 200);
    assert.equal(again.body.status, 'done');
    assert.equal(fake.calls, 1);

    const taskAfter = await request(`/api/tasks/${task.body.id}`);
    assert.equal(taskAfter.body.status, 'done');

    const history = await request(`/api/runs?taskId=${task.body.id}`);
    assert.equal(history.body.length, 1);
    assert.equal(history.body[0].status, 'done');
  } finally {
    server.close();
    fake.server.close();
  }
});
