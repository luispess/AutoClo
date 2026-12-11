// =====================================================================
// Bridge para computador/celular do usuário.
//
// IMPORTANTE: um backend hospedado na Vercel roda na nuvem da Vercel —
// ele NUNCA tem acesso direto ao seu computador ou celular pessoal (não
// existe "endereço" para a Vercel chegar até sua máquina). O jeito real
// de dar esse acesso é um pequeno programa que roda NO SEU computador/
// celular, autentica com DEVICE_BRIDGE_TOKEN, e fica perguntando ao hub
// "tem alguma tarefa de arquivo pra mim?" (long-polling). Este arquivo
// só cria/consulta esses jobs no banco; quem de fato lê/escreve o
// arquivo é o agente local, do lado de lá.
//
// Fluxo:
//   1. O motor do agente (src/agents/engine.js) cria um device_job.
//   2. O agente local faz GET /api/device/jobs/next (ver routes/connectors.js).
//   3. O agente local executa a ação na máquina dele e faz
//      POST /api/device/jobs/:id/result.
//   4. Esta função resolve a Promise que o motor está esperando.
// =====================================================================

const { query } = require('../db/pool');

async function enqueueJob({ runId, taskId, agentId, deviceName, action, resourceKey, payload }) {
  const { rows } = await query(
    `INSERT INTO device_jobs (run_id, task_id, agent_id, device_name, action, resource_key, payload)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [runId, taskId, agentId, deviceName, action, resourceKey, JSON.stringify(payload || {})]
  );
  return rows[0];
}

async function claimNextJob({ deviceName }) {
  const { rows } = await query(
    `UPDATE device_jobs SET status = 'claimed', claimed_at = now()
     WHERE id = (
       SELECT id FROM device_jobs
       WHERE device_name = $1 AND status = 'pending'
       ORDER BY created_at ASC
       FOR UPDATE SKIP LOCKED
       LIMIT 1
     )
     RETURNING *`,
    [deviceName]
  );
  return rows[0] || null;
}

async function submitJobResult({ jobId, success, result }) {
  const { rows } = await query(
    `UPDATE device_jobs SET status = $2, result = $3, finished_at = now()
     WHERE id = $1 RETURNING *`,
    [jobId, success ? 'done' : 'failed', JSON.stringify(result || {})]
  );
  return rows[0];
}

async function getJob(jobId) {
  const { rows } = await query('SELECT * FROM device_jobs WHERE id = $1', [jobId]);
  return rows[0] || null;
}

// Usado pelo motor do agente: espera (com timeout curto, compatível com
// o limite de execução de uma função serverless) o resultado de um job.
async function waitForJob({ jobId, timeoutMs = 25000, pollMs = 1000 }) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const job = await getJob(jobId);
    if (job && (job.status === 'done' || job.status === 'failed')) return job;
    await new Promise((r) => setTimeout(r, pollMs));
  }
  return getJob(jobId); // devolve o estado atual (provavelmente ainda "pending"/"claimed")
}

module.exports = { enqueueJob, claimNextJob, submitJobResult, getJob, waitForJob };
