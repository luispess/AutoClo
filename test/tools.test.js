const { test } = require('node:test');
const assert = require('node:assert');
const { toolsForAgent } = require('../src/providers/tools');

test('agente sem skills só tem finish_task', () => {
  const tools = toolsForAgent([]);
  assert.deepEqual(tools.map((t) => t.name), ['finish_task']);
});

test('skill com allowed_tools libera file_action', () => {
  const tools = toolsForAgent([{ allowed_tools: ['file_action'] }]);
  const names = tools.map((t) => t.name).sort();
  assert.deepEqual(names, ['file_action', 'finish_task']);
});
