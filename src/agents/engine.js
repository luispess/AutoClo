// =====================================================================
// Motor de execução do agente.
//
// Garantias desta versão (P0):
//   1. Um run só é avançado por uma requisição por vez (lease no banco).
//   2. A mensagem do assistente é persistida ANTES da execução das tools,
//      então timeout/retry retoma do ponto exato em vez de repetir o passo.
//   3. Cada tool call é registrada em run_actions antes de executar. Se o
//      processo morrer no meio de uma ação que altera dados, a próxima
//      tentativa NÃO executa de novo: devolve erro "interrompida".
//   4. Cancelamento é cooperativo: a flag é checada antes de cada passo e
//      de cada tool call.
//
// O avanço continua sendo puxado por HTTP (painel ou cron autenticado),
// mas agora sobrevive a refresh, cold start e retry.
// =====================================================================

const crypto = require('crypto');
const { query } = require('../db/pool');
const { resolveProvider } = require('../providers');
const { toolsForAgent } = require('../providers/tools');
const { buildSystemPrompt } = require('../skills/loader');
const { getAgentSkills } = require('./registry');
const { getTask, setTaskStatus, dependenciesSatisfied } = require('../tasks/manager');
const { performAction } = require('../connectors');
const { releaseAllLocksForTask } = require('../tasks/locks');
const env = require('../config/env');

const RUN_LEASE_SECONDS = 90;
const MAX_LISTED_RUNS = 50;

async function createRun({ taskId }) {
  const task = await getTask(taskId);
  if (!task) throw httpError(404, 'Tarefa não encontrada.');
  if (!task.agent_id) throw httpError(400, 'Tarefa sem agente designado. Atribua um agente antes de rodar.');

  const ok = await dependenciesSatisfied(task);
  if (!ok) throw httpError(409, 'Esta tarefa depende de outras que ainda não terminaram.');

  const active = await findActiveRun(taskId);
  if (active) return active; // idempotente: evita dois runs concorrentes para a mesma tarefa

  const { rows: agentRows } = await query('SELECT * FROM agents WHERE id = $1', [task.agent_id]);
  const agent = agentRows[0];
  if (!agent || !agent.is_active) throw httpError(400, 'Agente inexistente ou inativo.');

  const initialMessages = [{ role: 'user', content: [{ type: 'text', text: task.instructions }] }];

  const { rows } = await query(
    `INSERT INTO runs (task_id, agent_id, status, messages) VALUES ($1,$2,'running',$3) RETURNING *`,
    [taskId, agent.id, JSON.stringify(initialMessages)]
  );
  await setTaskStatus(taskId, 'running');
  return rows[0];
}

async function getRun(id) {
  const { rows } = await query('SELECT * FROM runs WHERE id = $1', [id]);
  return rows[0] || null;
}

async function findActiveRun(taskId) {
  const { rows } = await query(
    `SELECT * FROM runs WHERE task_id = $1 AND status = 'running' ORDER BY created_at DESC LIMIT 1`,
    [taskId]
  );
  return rows[0] || null;
}

async function listRuns({ taskId, limit = MAX_LISTED_RUNS } = {}) {
  const safeLimit = Math.min(MAX_LISTED_RUNS, Math.max(1, Number(limit) || MAX_LISTED_RUNS));
  if (taskId) {
    const { rows } = await query(
      `SELECT id, task_id, agent_id, status, step_count, result, error, created_at, updated_at
         FROM runs WHERE task_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [taskId, safeLimit]
    );
    return rows;
  }
  const { rows } = await query(
    `SELECT id, task_id, agent_id, status, step_count, result, error, created_at, updated_at
       FROM runs ORDER BY created_at DESC LIMIT $1`,
    [safeLimit]
  );
  return rows;
}

// Tenta assumir o run. Retorna null se outra requisição tem o lease.
async function claimRun(runId, workerId) {
  const { rows } = await query(
    `UPDATE runs
        SET locked_by = $2,
            lease_expires_at = now() + ($3::int * interval '1 second'),
            updated_at = now()
      WHERE id = $1
        AND status = 'running'
        AND (lease_expires_at IS NULL OR lease_expires_at < now())
      RETURNING *`,
    [runId, workerId, RUN_LEASE_SECONDS]
  );
  return rows[0] || null;
}

async function renewLease(runId) {
  await query(
    `UPDATE runs SET lease_expires_at = now() + ($2::int * interval '1 second'), updated_at = now() WHERE id = $1`,
    [runId, RUN_LEASE_SECONDS]
  );
}

async function releaseLease(runId) {
  await query(
    `UPDATE runs SET lease_expires_at = NULL, locked_by = NULL, updated_at = now() WHERE id = $1`,
    [runId]
  );
}

async function isCancelRequested(runId) {
  const { rows } = await query('SELECT cancel_requested FROM runs WHERE id = $1', [runId]);
  return Boolean(rows[0]?.cancel_requested);
}

async function getActionRecord(runId, toolUseId) {
  const { rows } = await query(
    'SELECT * FROM run_actions WHERE run_id = $1 AND tool_use_id = $2',
    [runId, toolUseId]
  );
  return rows[0] || null;
}

async function savePendingResults(runId, results) {
  await query(
    `UPDATE runs SET pending_results = $2, updated_at = now() WHERE id = $1`,
    [runId, JSON.stringify(results)]
  );
}

function isReadOnlyAction(action) {
  return action === 'read' || action === 'list';
}

// Executa (ou reproduz) uma tool call com semântica de no máximo uma vez
// para ações que alteram dados.
async function executeToolCall({ call, run, task, agent, runtimeContext }) {
  const input = call.input || {};
  const { connector, action, resource_key: resourceKey, args } = input;

  const stored = await getActionRecord(run.id, call.id);
  if (stored && stored.result !== null && stored.result !== undefined) {
    return {
      tool_use_id: call.id,
      name: call.name,
      content: stored.result,
      is_error: Boolean(stored.is_error),
    };
  }

  if (stored && !isReadOnlyAction(action)) {
    // A ação começou mas nunca foi confirmada. Não repetimos para não
    // duplicar commit/escrita/exclusão; o modelo recebe um erro claro.
    return {
      tool_use_id: call.id,
      name: call.name,
      content: {
        error:
          'A ação anterior foi interrompida antes de ser confirmada. ' +
          'Verifique o resultado no conector antes de tentar novamente.',
      },
      is_error: true,
    };
  }

  if (!stored) {
    await query(
      `INSERT INTO run_actions (run_id, tool_use_id, tool_name, connector, action, resource_key, input)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (run_id, tool_use_id) DO NOTHING`,
      [
        run.id,
        call.id,
        call.name,
        connector || null,
        action || null,
        resourceKey || null,
        JSON.stringify(args || {}),
      ]
    );
  }

  try {
    const result = await performAction({
      agent,
      task,
      run,
      connector,
      action,
      resourceKey,
      args: args || {},
      runtimeContext,
    });
    await query(
      `UPDATE run_actions SET result = $3, is_error = false, updated_at = now()
        WHERE run_id = $1 AND tool_use_id = $2`,
      [run.id, call.id, JSON.stringify(result ?? null)]
    );
    return { tool_use_id: call.id, name: call.name, content: result, is_error: false };
  } catch (err) {
    const errorResult = { error: err.message };
    await query(
      `UPDATE run_actions SET result = $3, is_error = true, updated_at = now()
        WHERE run_id = $1 AND tool_use_id = $2`,
      [run.id, call.id, JSON.stringify(errorResult)]
    );
    return { tool_use_id: call.id, name: call.name, content: errorResult, is_error: true };
  }
}

// Avança a execução em até N passos (chamadas ao modelo), ou até terminar.
async function advanceRun(runId, runtimeContext = {}) {
  if (!runtimeContext || typeof runtimeContext !== 'object') runtimeContext = {};
  const maxSteps = Math.max(1, Math.min(12, Number(runtimeContext.maxSteps) || env.maxStepsPerRequest));

  const workerId = crypto.randomUUID();
  const run = await claimRun(runId, workerId);
  if (!run) {
    const existing = await getRun(runId);
    if (!existing) throw httpError(404, 'Execução (run) não encontrada.');
    if (existing.status !== 'running') return existing;
    throw httpError(409, 'Esta execução já está sendo processada. Tente novamente em instantes.');
  }

  const task = await getTask(run.task_id);
  const { rows: agentRows } = await query('SELECT * FROM agents WHERE id = $1', [run.agent_id]);
  const agent = agentRows[0];

  const skills = await getAgentSkills(agent.id);
  const systemPrompt = buildSystemPrompt(agent, skills);
  const tools = toolsForAgent(skills);
  const provider = resolveProvider(agent);

  let messages = Array.isArray(run.messages) ? run.messages : [];
  let pendingCalls = Array.isArray(run.pending_tool_calls) ? run.pending_tool_calls : null;
  let pendingResults = Array.isArray(run.pending_results) ? run.pending_results : [];
  let stepsTaken = 0;
  let finalStatus = 'running';
  let finalResult = null;
  let errorMessage = null;
  let cancelled = false;

  try {
    // -----------------------------------------------------------------
    // 1) Retoma tool calls que ficaram pendentes na requisição anterior.
    // -----------------------------------------------------------------
    if (pendingCalls && pendingCalls.length > 0) {
      const completed = new Set(pendingResults.map((r) => r.tool_use_id));
      for (const call of pendingCalls) {
        if (completed.has(call.id)) continue;
        if (await isCancelRequested(runId)) {
          cancelled = true;
          break;
        }
        const result = await executeToolCall({ call, run, task, agent, runtimeContext });
        pendingResults.push(result);
        completed.add(call.id);
        await savePendingResults(runId, pendingResults);
        await renewLease(runId);
      }

      if (!cancelled) {
        messages = [...messages, provider.adapter.toolResultsMessage(pendingResults)];
        pendingCalls = null;
        pendingResults = [];
        await query(
          `UPDATE runs
              SET messages = $2, pending_tool_calls = NULL, pending_results = NULL,
                  lease_expires_at = now() + ($3::int * interval '1 second'), updated_at = now()
            WHERE id = $1`,
          [runId, JSON.stringify(messages), RUN_LEASE_SECONDS]
        );
      }
    }

    // -----------------------------------------------------------------
    // 2) Loop normal: modelo -> tools -> modelo...
    // -----------------------------------------------------------------
    while (!cancelled && stepsTaken < maxSteps) {
      if (await isCancelRequested(runId)) {
        cancelled = true;
        break;
      }
      await renewLease(runId);
      stepsTaken++;

      const stepResult = await provider.call({ systemPrompt, messages, tools });
      messages = [...messages, stepResult.neutralAssistantMessage];

      const finishCall = stepResult.toolCalls.find((c) => c.name === 'finish_task');
      if (finishCall) {
        const input = finishCall.input || {};
        finalStatus = input.status === 'waiting_input' ? 'waiting_input' : input.status === 'failed' ? 'failed' : 'done';
        finalResult = { summary: input.summary || '' };
        await query(
          `UPDATE runs
              SET messages = $2, status = $3, result = $4, step_count = step_count + 1,
                  pending_tool_calls = NULL, pending_results = NULL,
                  lease_expires_at = NULL, locked_by = NULL, updated_at = now()
            WHERE id = $1`,
          [runId, JSON.stringify(messages), finalStatus, JSON.stringify(finalResult)]
        );
        break;
      }

      const fileCalls = stepResult.toolCalls.filter((c) => c.name === 'file_action');
      const unsupportedCalls = stepResult.toolCalls.filter((c) => c.name !== 'file_action');

      if (fileCalls.length === 0 && unsupportedCalls.length === 0) {
        finalStatus = 'waiting_input';
        finalResult = {
          summary: 'O agente respondeu em texto sem concluir a tarefa (finish_task não foi chamado).',
        };
        await query(
          `UPDATE runs
              SET messages = $2, status = $3, result = $4, step_count = step_count + 1,
                  pending_tool_calls = NULL, pending_results = NULL,
                  lease_expires_at = NULL, locked_by = NULL, updated_at = now()
            WHERE id = $1`,
          [runId, JSON.stringify(messages), finalStatus, JSON.stringify(finalResult)]
        );
        break;
      }

      // Persiste a mensagem do assistente ANTES de executar qualquer tool.
      await query(
        `UPDATE runs
            SET messages = $2, pending_tool_calls = $3, pending_results = '[]'::jsonb,
                step_count = step_count + 1,
                lease_expires_at = now() + ($4::int * interval '1 second'), updated_at = now()
          WHERE id = $1`,
        [runId, JSON.stringify(messages), JSON.stringify(stepResult.toolCalls), RUN_LEASE_SECONDS]
      );

      const toolResultBlocks = [];
      for (const call of unsupportedCalls) {
        toolResultBlocks.push({
          tool_use_id: call.id,
          name: call.name,
          content: { error: `Ferramenta não suportada pelo motor: ${call.name}.` },
          is_error: true,
        });
      }

      for (const call of fileCalls) {
        if (await isCancelRequested(runId)) {
          cancelled = true;
          break;
        }
        const result = await executeToolCall({ call, run, task, agent, runtimeContext });
        toolResultBlocks.push(result);
        await savePendingResults(runId, toolResultBlocks);
        await renewLease(runId);
      }

      if (cancelled) break;

      messages = [...messages, provider.adapter.toolResultsMessage(toolResultBlocks)];
      await query(
        `UPDATE runs
            SET messages = $2, pending_tool_calls = NULL, pending_results = NULL,
                lease_expires_at = now() + ($3::int * interval '1 second'), updated_at = now()
          WHERE id = $1`,
        [runId, JSON.stringify(messages), RUN_LEASE_SECONDS]
      );
    }

    if (cancelled) finalStatus = 'cancelled';
  } catch (err) {
    errorMessage = err.message;
    finalStatus = 'failed';
  }

  // -------------------------------------------------------------------
  // 3) Fecha o estado. Se ainda está 'running', devolve o lease para que
  //    o painel/cron possa chamar o próximo passo imediatamente.
  // -------------------------------------------------------------------
  if (finalStatus === 'running') {
    await releaseLease(runId);
  } else {
    await query(
      `UPDATE runs
          SET status = $2, result = $3, error = $4, pending_tool_calls = NULL,
              pending_results = NULL, lease_expires_at = NULL, locked_by = NULL, updated_at = now()
        WHERE id = $1`,
      [runId, finalStatus, finalResult ? JSON.stringify(finalResult) : null, errorMessage]
    );
    await setTaskStatus(
      task.id,
      finalStatus === 'done'
        ? 'done'
        : finalStatus === 'waiting_input'
          ? 'waiting_input'
          : finalStatus === 'cancelled'
            ? 'pending'
            : 'failed'
    );
    await releaseAllLocksForTask(task.id); // nunca deixa locks presos
  }

  return getRun(runId);
}

async function cancelRun(runId) {
  const run = await getRun(runId);
  if (!run) throw httpError(404, 'Execução (run) não encontrada.');
  if (!['running', 'waiting_input'].includes(run.status)) {
    throw httpError(409, 'Esta execução não está ativa.');
  }
  await query(
    `UPDATE runs
        SET status = 'cancelled', cancel_requested = true, lease_expires_at = NULL,
            locked_by = NULL, updated_at = now()
      WHERE id = $1`,
    [runId]
  );
  await setTaskStatus(run.task_id, 'pending');
  await releaseAllLocksForTask(run.task_id);
  return getRun(runId);
}

async function requestCancel(runId) {
  await query(
    `UPDATE runs SET cancel_requested = true, updated_at = now() WHERE id = $1`,
    [runId]
  );
  return getRun(runId);
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  err.publicMessage = message;
  return err;
}

module.exports = {
  createRun,
  getRun,
  findActiveRun,
  listRuns,
  advanceRun,
  cancelRun,
  requestCancel,
};
