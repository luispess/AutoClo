const { query } = require('../db/pool');

async function logAudit({ runId, taskId, agentId, connector, action, resourceKey, success, detail }) {
  try {
    await query(
      `INSERT INTO audit_log (run_id, task_id, agent_id, connector, action, resource_key, success, detail)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [runId || null, taskId || null, agentId || null, connector, action, resourceKey, success, detail ? JSON.stringify(detail) : null]
    );
  } catch (err) {
    // Auditoria nunca deve derrubar a execução de uma tarefa.
    console.error('Falha ao gravar audit_log:', err.message);
  }
}

module.exports = { logAudit };
