// =====================================================================
// Motor de execução do agente.
//
// Cada chamada a runStep() dá até `env.maxStepsPerRequest` "voltas" de
// (chamar o modelo -> executar tool calls -> repetir) e SALVA o estado
// (mensagens, step_count) no banco antes de retornar. Isso é proposital:
// funções serverless da Vercel têm um tempo máximo de execução, então
// uma tarefa longa não roda tudo numa chamada só — ela avança um pedaço
// por requisição HTTP e quem chama (seu painel/cron) continua chamando
// POST /api/runs/:id/step até o status virar 'done'/'failed'/'waiting_input'.
// =====================================================================

const { query } = require('../db/pool');
const { resolveProvider } = require('../providers');
const { toolsForAgent } = require('../providers/tools');
const { buildSystemPrompt } = require('../skills/loader');
const { getAgentSkills } = require('./registry');
const { getTask, setTaskStatus, dependenciesSatisfied } = require('../tasks/manager');
const { performAction } = require('../connectors');
const { releaseAllLocksForTask } = require('../tasks/locks');
const env = require('../config/env');

async function createRun({ taskId }) {
  const task = await getTask(taskId);
  if (!task) throw httpError(404, 'Tarefa não encontrada.');
  if (!task.agent_id) throw httpError(400, 'Tarefa sem agente designado. Atribua um agente antes de rodar.');

  const ok = await dependenciesSatisfied(task);
  if (!ok) throw httpError(409, 'Esta tarefa depende de outras que ainda não terminaram.');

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

// Avança a execução em até N passos (chamadas ao modelo), ou até ela terminar.
async function advanceRun(runId, runtimeContext = {}) {
  const run = await getRun(runId);
  if (!run) throw httpError(404, 'Execução (run) não encontrada.');
  if (run.status !== 'running') return run; // já terminou, falhou ou está esperando input

  const task = await getTask(run.task_id);
  const { rows: agentRows } = await query('SELECT * FROM agents WHERE id = $1', [run.agent_id]);
  const agent = agentRows[0];

  const skills = await getAgentSkills(agent.id);
  const systemPrompt = buildSystemPrompt(agent, skills);
  const tools = toolsForAgent(skills);
  const provider = resolveProvider(agent);

  let messages = run.messages;
  let stepsTaken = 0;
  let finalStatus = 'running';
  let finalResult = null;
  let errorMessage = null;

  try {
    while (stepsTaken < env.maxStepsPerRequest) {
      stepsTaken++;

      const stepResult = await provider.call({ systemPrompt, messages, tools });
      messages = [...messages, stepResult.neutralAssistantMessage];

      const finishCall = stepResult.toolCalls.find((c) => c.name === 'finish_task');
      if (finishCall) {
        finalStatus = finishCall.input.status === 'waiting_input' ? 'waiting_input' : finishCall.input.status === 'failed' ? 'failed' : 'done';
        finalResult = { summary: finishCall.input.summary };
        break;
      }

      const fileCalls = stepResult.toolCalls.filter((c) => c.name === 'file_action');
      if (fileCalls.length === 0) {
        // Modelo não pediu nenhuma ferramenta e não chamou finish_task — encerra
        // este passo e deixa como está (provavelmente só texto). Se não há mais
        // tool_use, consideramos a rodada concluída para evitar loop infinito.
        if (stepResult.toolCalls.length === 0) {
          finalStatus = 'waiting_input';
          finalResult = { summary: 'O agente respondeu em texto sem concluir a tarefa (finish_task não foi chamado).' };
          break;
        }
        continue;
      }

      const toolResultBlocks = [];
      for (const call of fileCalls) {
        const { connector, action, resource_key: resourceKey, args } = call.input;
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
          toolResultBlocks.push({ tool_use_id: call.id, name: call.name, content: result, is_error: false });
        } catch (err) {
          toolResultBlocks.push({ tool_use_id: call.id, name: call.name, content: { error: err.message }, is_error: true });
        }
      }
      messages = [...messages, provider.adapter.toolResultsMessage(toolResultBlocks)];
    }
  } catch (err) {
    errorMessage = err.message;
    finalStatus = 'failed';
  }

  const stepCount = run.step_count + stepsTaken;
  const status = finalStatus === 'running' ? 'running' : finalStatus; // 'running' aqui significa "ainda não terminou, continue chamando advanceRun"

  const { rows } = await query(
    `UPDATE runs SET messages = $2, step_count = $3, status = $4, result = $5, error = $6, updated_at = now()
     WHERE id = $1 RETURNING *`,
    [runId, JSON.stringify(messages), stepCount, status, finalResult ? JSON.stringify(finalResult) : null, errorMessage]
  );

  if (status !== 'running') {
    await setTaskStatus(task.id, status === 'done' ? 'done' : status === 'waiting_input' ? 'waiting_input' : 'failed');
    await releaseAllLocksForTask(task.id); // garante que a tarefa não deixe locks presos
  }

  return rows[0];
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  err.publicMessage = message;
  return err;
}

module.exports = { createRun, getRun, advanceRun };
