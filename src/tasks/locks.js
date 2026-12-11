// =====================================================================
// Locks de recurso: impedem que dois agentes mexam no MESMO arquivo/pasta
// ao mesmo tempo. É a peça central do "isolamento entre IAs" pedido:
// cada agente só mexe no que está no escopo da sua própria tarefa, e um
// lock de curta duração no banco evita corrida mesmo se duas tarefas
// tentarem tocar no mesmo recurso.
// =====================================================================

const { withTransaction } = require('../db/pool');

const DEFAULT_TTL_SECONDS = 120;

class LockError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LockError';
    this.status = 409;
    this.publicMessage = message;
  }
}

// Tenta adquirir (ou renovar, se já for do mesmo agente/tarefa) o lock de um recurso.
async function acquireLock({ resourceKey, taskId, agentId, ttlSeconds = DEFAULT_TTL_SECONDS }) {
  return withTransaction(async (client) => {
    await client.query('DELETE FROM resource_locks WHERE expires_at < now()');

    const { rows } = await client.query(
      'SELECT * FROM resource_locks WHERE resource_key = $1 FOR UPDATE',
      [resourceKey]
    );
    const existing = rows[0];

    if (existing && existing.task_id !== taskId) {
      throw new LockError(
        `O recurso "${resourceKey}" está em uso pela tarefa ${existing.task_id} (agente ${existing.agent_id}). ` +
          `Tente novamente em instantes.`
      );
    }

    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    await client.query(
      `INSERT INTO resource_locks (resource_key, task_id, agent_id, locked_at, expires_at)
       VALUES ($1, $2, $3, now(), $4)
       ON CONFLICT (resource_key)
       DO UPDATE SET task_id = $2, agent_id = $3, locked_at = now(), expires_at = $4`,
      [resourceKey, taskId, agentId, expiresAt]
    );
    return true;
  });
}

async function releaseLock({ resourceKey, taskId }) {
  await withTransaction(async (client) => {
    await client.query(
      'DELETE FROM resource_locks WHERE resource_key = $1 AND task_id = $2',
      [resourceKey, taskId]
    );
  });
}

async function releaseAllLocksForTask(taskId) {
  await withTransaction(async (client) => {
    await client.query('DELETE FROM resource_locks WHERE task_id = $1', [taskId]);
  });
}

module.exports = { acquireLock, releaseLock, releaseAllLocksForTask, LockError };
