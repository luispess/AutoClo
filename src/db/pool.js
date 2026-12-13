// In-memory PostgreSQL fallback for local runtime without DB, and Neon Serverless Pool when DATABASE_URL is configured.
const crypto = require('crypto');
require('../config/env');

const store = {
  agents: [],
  skills: [],
  agent_skills: [],
  projects: [],
  tasks: [],
  resource_locks: [],
  runs: [],
  audit_log: [],
  device_jobs: [],
  webhook_events: [],
  run_actions: [],
  oauth_states: [],
  oauth_sessions: [],
};

let auditSeq = 1;

function parseJson(val, fallback) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      return fallback;
    }
  }
  return val;
}

function clone(obj) {
  return obj ? JSON.parse(JSON.stringify(obj)) : obj;
}

function normalizeSql(text) {
  return text.replace(/\s+/g, ' ').trim();
}

async function mockQuery(text, params = []) {
  const sql = normalizeSql(text);
  const upper = sql.toUpperCase();

  if (upper === 'BEGIN' || upper === 'COMMIT' || upper === 'ROLLBACK') {
    return { rows: [] };
  }

  // --- AGENTS ---
  if (upper.startsWith('INSERT INTO AGENTS')) {
    const [name, provider, model, systemPrompt, permissionsRaw] = params;
    if (store.agents.some((a) => a.name === name)) {
      const err = new Error(`Já existe um agente com o nome "${name}".`);
      err.status = 409;
      err.publicMessage = err.message;
      throw err;
    }
    const now = new Date().toISOString();
    const row = {
      id: crypto.randomUUID(),
      name,
      provider,
      model,
      system_prompt: systemPrompt || '',
      permissions: parseJson(permissionsRaw, { create: true, modify: true, delete: false, connectors: [] }),
      is_active: true,
      created_at: now,
      updated_at: now,
    };
    store.agents.push(row);
    return { rows: [clone(row)] };
  }

  if (upper === 'SELECT * FROM AGENTS ORDER BY CREATED_AT DESC') {
    const rows = [...store.agents].sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { rows: rows.map(clone) };
  }

  if (upper === 'SELECT * FROM AGENTS WHERE ID = $1') {
    const row = store.agents.find((a) => a.id === params[0]);
    return { rows: row ? [clone(row)] : [] };
  }

  if (upper.startsWith('UPDATE AGENTS SET')) {
    const id = params[params.length - 1];
    const row = store.agents.find((a) => a.id === id);
    if (!row) return { rows: [] };
    const setPart = sql.slice(sql.toUpperCase().indexOf('SET ') + 4, sql.toUpperCase().indexOf(' WHERE '));
    const assignments = setPart.split(',').map((s) => s.trim());
    for (const part of assignments) {
      const m = part.match(/^(\w+)\s*=\s*\$(\d+)$/);
      if (m) {
        const col = m[1];
        const idx = Number(m[2]) - 1;
        row[col] = col === 'permissions' ? parseJson(params[idx], row.permissions) : params[idx];
      }
    }
    row.updated_at = new Date().toISOString();
    return { rows: [clone(row)] };
  }

  if (upper === 'DELETE FROM AGENTS WHERE ID = $1') {
    const id = params[0];
    store.agents = store.agents.filter((a) => a.id !== id);
    store.agent_skills = store.agent_skills.filter((as) => as.agent_id !== id);
    store.tasks.forEach((t) => {
      if (t.agent_id === id) t.agent_id = null;
    });
    return { rows: [] };
  }

  // --- AGENT_SKILLS ---
  if (upper.startsWith('INSERT INTO AGENT_SKILLS')) {
    const [agentId, skillId] = params;
    const exists = store.agent_skills.some((r) => r.agent_id === agentId && r.skill_id === skillId);
    if (!exists) store.agent_skills.push({ agent_id: agentId, skill_id: skillId });
    return { rows: [] };
  }

  if (upper === 'DELETE FROM AGENT_SKILLS WHERE AGENT_ID = $1 AND SKILL_ID = $2') {
    const [agentId, skillId] = params;
    store.agent_skills = store.agent_skills.filter((r) => !(r.agent_id === agentId && r.skill_id === skillId));
    return { rows: [] };
  }

  if (upper.startsWith('SELECT S.* FROM SKILLS S JOIN AGENT_SKILLS')) {
    const agentId = params[0];
    const skillIds = new Set(store.agent_skills.filter((r) => r.agent_id === agentId).map((r) => r.skill_id));
    const rows = store.skills.filter((s) => skillIds.has(s.id));
    return { rows: rows.map(clone) };
  }

  // --- SKILLS ---
  if (upper.startsWith('INSERT INTO SKILLS')) {
    const [name, description, instructions, allowedToolsRaw] = params;
    if (store.skills.some((s) => s.name === name)) {
      const err = new Error(`Já existe uma skill com o nome "${name}".`);
      err.status = 409;
      err.publicMessage = err.message;
      throw err;
    }
    const row = {
      id: crypto.randomUUID(),
      name,
      description: description || '',
      instructions: instructions || '',
      allowed_tools: parseJson(allowedToolsRaw, []),
      created_at: new Date().toISOString(),
    };
    store.skills.push(row);
    return { rows: [clone(row)] };
  }

  if (upper === 'SELECT * FROM SKILLS ORDER BY CREATED_AT DESC') {
    const rows = [...store.skills].sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { rows: rows.map(clone) };
  }

  if (upper === 'SELECT * FROM SKILLS WHERE ID = $1') {
    const row = store.skills.find((s) => s.id === params[0]);
    return { rows: row ? [clone(row)] : [] };
  }

  if (upper.startsWith('UPDATE SKILLS SET')) {
    const id = params[params.length - 1];
    const row = store.skills.find((s) => s.id === id);
    if (!row) return { rows: [] };
    const setPart = sql.slice(sql.toUpperCase().indexOf('SET ') + 4, sql.toUpperCase().indexOf(' WHERE '));
    const assignments = setPart.split(',').map((s) => s.trim());
    for (const part of assignments) {
      const m = part.match(/^(\w+)\s*=\s*\$(\d+)$/);
      if (m) {
        const col = m[1];
        const idx = Number(m[2]) - 1;
        row[col] = col === 'allowed_tools' ? parseJson(params[idx], row.allowed_tools) : params[idx];
      }
    }
    return { rows: [clone(row)] };
  }

  if (upper === 'DELETE FROM SKILLS WHERE ID = $1') {
    const id = params[0];
    store.skills = store.skills.filter((s) => s.id !== id);
    store.agent_skills = store.agent_skills.filter((as) => as.skill_id !== id);
    return { rows: [] };
  }

  // --- PROJECTS ---
  if (upper.startsWith('INSERT INTO PROJECTS')) {
    const [name, description] = params;
    const row = {
      id: crypto.randomUUID(),
      name,
      description: description || '',
      created_at: new Date().toISOString(),
    };
    store.projects.push(row);
    return { rows: [clone(row)] };
  }

  if (upper === 'SELECT * FROM PROJECTS ORDER BY CREATED_AT DESC') {
    const rows = [...store.projects].sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { rows: rows.map(clone) };
  }

  // --- TASKS ---
  if (upper.startsWith('INSERT INTO TASKS')) {
    const [projectId, agentId, title, instructions, resourceScopeRaw, dependsOn] = params;
    const now = new Date().toISOString();
    const row = {
      id: crypto.randomUUID(),
      project_id: projectId,
      agent_id: agentId || null,
      title,
      instructions,
      resource_scope: parseJson(resourceScopeRaw, []),
      status: 'pending',
      depends_on: Array.isArray(dependsOn) ? dependsOn : [],
      created_at: now,
      updated_at: now,
    };
    store.tasks.push(row);
    return { rows: [clone(row)] };
  }

  if (upper === 'SELECT * FROM TASKS WHERE PROJECT_ID = $1 ORDER BY CREATED_AT ASC') {
    const rows = store.tasks
      .filter((t) => t.project_id === params[0])
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    return { rows: rows.map(clone) };
  }

  if (upper === 'SELECT * FROM TASKS ORDER BY CREATED_AT ASC') {
    const rows = [...store.tasks].sort((a, b) => a.created_at.localeCompare(b.created_at));
    return { rows: rows.map(clone) };
  }

  if (upper === 'SELECT * FROM TASKS WHERE ID = $1') {
    const row = store.tasks.find((t) => t.id === params[0]);
    return { rows: row ? [clone(row)] : [] };
  }

  if (upper.startsWith('UPDATE TASKS SET STATUS = $2')) {
    const [id, status] = params;
    const row = store.tasks.find((t) => t.id === id);
    if (!row) return { rows: [] };
    row.status = status;
    row.updated_at = new Date().toISOString();
    return { rows: [clone(row)] };
  }

  if (upper.startsWith('UPDATE TASKS SET AGENT_ID = $2')) {
    const [id, agentId] = params;
    const row = store.tasks.find((t) => t.id === id);
    if (!row) return { rows: [] };
    row.agent_id = agentId || null;
    row.updated_at = new Date().toISOString();
    return { rows: [clone(row)] };
  }

  if (upper.startsWith('SELECT ID, STATUS FROM TASKS WHERE ID = ANY')) {
    const ids = new Set(params[0] || []);
    const rows = store.tasks.filter((t) => ids.has(t.id)).map((t) => ({ id: t.id, status: t.status }));
    return { rows };
  }

  // --- RESOURCE_LOCKS ---
  if (upper === 'DELETE FROM RESOURCE_LOCKS WHERE EXPIRES_AT < NOW()') {
    const now = Date.now();
    store.resource_locks = store.resource_locks.filter((l) => new Date(l.expires_at).getTime() >= now);
    return { rows: [] };
  }

  if (upper.startsWith('SELECT * FROM RESOURCE_LOCKS WHERE RESOURCE_KEY = $1')) {
    const row = store.resource_locks.find((l) => l.resource_key === params[0]);
    return { rows: row ? [clone(row)] : [] };
  }

  if (upper.startsWith('INSERT INTO RESOURCE_LOCKS')) {
    const [resourceKey, taskId, agentId, expiresAt] = params;
    const now = new Date().toISOString();
    const exp = expiresAt instanceof Date ? expiresAt.toISOString() : String(expiresAt);
    const existing = store.resource_locks.find((l) => l.resource_key === resourceKey);
    if (existing) {
      existing.task_id = taskId;
      existing.agent_id = agentId;
      existing.locked_at = now;
      existing.expires_at = exp;
    } else {
      store.resource_locks.push({
        resource_key: resourceKey,
        task_id: taskId,
        agent_id: agentId,
        locked_at: now,
        expires_at: exp,
      });
    }
    return { rows: [] };
  }

  if (upper === 'DELETE FROM RESOURCE_LOCKS WHERE RESOURCE_KEY = $1 AND TASK_ID = $2') {
    const [resourceKey, taskId] = params;
    store.resource_locks = store.resource_locks.filter(
      (l) => !(l.resource_key === resourceKey && l.task_id === taskId)
    );
    return { rows: [] };
  }

  if (upper === 'DELETE FROM RESOURCE_LOCKS WHERE TASK_ID = $1') {
    store.resource_locks = store.resource_locks.filter((l) => l.task_id !== params[0]);
    return { rows: [] };
  }

  // --- RUNS ---
  if (upper.startsWith('INSERT INTO RUNS')) {
    const [taskId, agentId, messagesRaw] = params;
    const now = new Date().toISOString();
    const row = {
      id: crypto.randomUUID(),
      task_id: taskId,
      agent_id: agentId,
      status: 'running',
      messages: parseJson(messagesRaw, []),
      step_count: 0,
      result: null,
      error: null,
      pending_tool_calls: null,
      pending_results: null,
      lease_expires_at: null,
      locked_by: null,
      cancel_requested: false,
      created_at: now,
      updated_at: now,
    };
    store.runs.push(row);
    return { rows: [clone(row)] };
  }

  if (upper === 'SELECT * FROM RUNS WHERE ID = $1') {
    const row = store.runs.find((r) => r.id === params[0]);
    return { rows: row ? [clone(row)] : [] };
  }

  if (upper.startsWith('SELECT CANCEL_REQUESTED FROM RUNS WHERE ID = $1')) {
    const row = store.runs.find((r) => r.id === params[0]);
    return { rows: row ? [{ cancel_requested: Boolean(row.cancel_requested) }] : [] };
  }

  if (upper.startsWith("SELECT * FROM RUNS WHERE TASK_ID = $1 AND STATUS = 'RUNNING'")) {
    const rows = store.runs
      .filter((r) => r.task_id === params[0] && r.status === 'running')
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 1);
    return { rows: rows.map(clone) };
  }

  if (upper.startsWith('SELECT * FROM RUNS WHERE TASK_ID = $1 ORDER BY CREATED_AT DESC')) {
    const limit = Number(params[1]) || 50;
    const rows = store.runs
      .filter((r) => r.task_id === params[0])
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
    return { rows: rows.map(clone) };
  }

  if (upper.startsWith('SELECT ID, TASK_ID, AGENT_ID, STATUS, STEP_COUNT') && upper.includes('WHERE TASK_ID = $1')) {
    const limit = Number(params[1]) || 50;
    const rows = store.runs
      .filter((r) => r.task_id === params[0])
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit)
      .map((r) => ({
        id: r.id,
        task_id: r.task_id,
        agent_id: r.agent_id,
        status: r.status,
        step_count: r.step_count,
        result: r.result,
        error: r.error,
        created_at: r.created_at,
        updated_at: r.updated_at,
      }));
    return { rows };
  }

  if (upper.startsWith('SELECT ID, TASK_ID, AGENT_ID, STATUS, STEP_COUNT')) {
    const limit = params[0] ? Number(params[0]) : 50;
    const rows = [...store.runs]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit)
      .map((r) => ({
        id: r.id,
        task_id: r.task_id,
        agent_id: r.agent_id,
        status: r.status,
        step_count: r.step_count,
        result: r.result,
        error: r.error,
        created_at: r.created_at,
        updated_at: r.updated_at,
      }));
    return { rows };
  }

  if (upper.startsWith("SELECT ID FROM RUNS WHERE STATUS = 'RUNNING'")) {
    const now = Date.now();
    const limit = Number(params[0]) || 3;
    const rows = store.runs
      .filter(
        (r) =>
          r.status === 'running' &&
          (!r.lease_expires_at || new Date(r.lease_expires_at).getTime() < now)
      )
      .sort((a, b) => String(a.updated_at).localeCompare(String(b.updated_at)))
      .slice(0, limit)
      .map((r) => ({ id: r.id }));
    return { rows };
  }

  if (upper.startsWith('UPDATE RUNS SET LOCKED_BY = $2')) {
    const [id, worker, seconds] = params;
    const row = store.runs.find((r) => r.id === id);
    const now = Date.now();
    if (!row || row.status !== 'running') return { rows: [] };
    if (row.lease_expires_at && new Date(row.lease_expires_at).getTime() > now) return { rows: [] };
    row.locked_by = worker;
    row.lease_expires_at = new Date(now + Number(seconds) * 1000).toISOString();
    row.updated_at = new Date(now).toISOString();
    return { rows: [clone(row)] };
  }

  if (upper.startsWith("UPDATE RUNS SET LEASE_EXPIRES_AT = NOW() +")) {
    const [id, seconds] = params;
    const row = store.runs.find((r) => r.id === id);
    if (!row) return { rows: [] };
    row.lease_expires_at = new Date(Date.now() + Number(seconds) * 1000).toISOString();
    row.updated_at = new Date().toISOString();
    return { rows: [clone(row)] };
  }

  if (upper.startsWith('UPDATE RUNS SET LEASE_EXPIRES_AT = NULL')) {
    const row = store.runs.find((r) => r.id === params[0]);
    if (!row) return { rows: [] };
    row.lease_expires_at = null;
    row.locked_by = null;
    row.updated_at = new Date().toISOString();
    return { rows: [clone(row)] };
  }

  if (upper.startsWith('UPDATE RUNS SET CANCEL_REQUESTED = TRUE')) {
    const row = store.runs.find((r) => r.id === params[0]);
    if (!row) return { rows: [] };
    row.cancel_requested = true;
    row.updated_at = new Date().toISOString();
    return { rows: [clone(row)] };
  }

  if (upper.startsWith('UPDATE RUNS SET MESSAGES = $2, STATUS = $3')) {
    const [id, messagesRaw, status, resultRaw] = params;
    const row = store.runs.find((r) => r.id === id);
    if (!row) return { rows: [] };
    row.messages = parseJson(messagesRaw, row.messages);
    row.status = status;
    row.result = resultRaw ? parseJson(resultRaw, null) : null;
    row.step_count += 1;
    row.pending_tool_calls = null;
    row.pending_results = null;
    row.lease_expires_at = null;
    row.locked_by = null;
    row.updated_at = new Date().toISOString();
    return { rows: [clone(row)] };
  }

  if (upper.startsWith('UPDATE RUNS SET MESSAGES = $2, PENDING_TOOL_CALLS = $3')) {
    const [id, messagesRaw, callsRaw, seconds] = params;
    const row = store.runs.find((r) => r.id === id);
    if (!row) return { rows: [] };
    row.messages = parseJson(messagesRaw, row.messages);
    row.pending_tool_calls = parseJson(callsRaw, null);
    row.pending_results = [];
    row.step_count += 1;
    row.lease_expires_at = new Date(Date.now() + Number(seconds || 90) * 1000).toISOString();
    row.updated_at = new Date().toISOString();
    return { rows: [clone(row)] };
  }

  if (upper.startsWith('UPDATE RUNS SET MESSAGES = $2, PENDING_TOOL_CALLS = NULL')) {
    const [id, messagesRaw, seconds] = params;
    const row = store.runs.find((r) => r.id === id);
    if (!row) return { rows: [] };
    row.messages = parseJson(messagesRaw, row.messages);
    row.pending_tool_calls = null;
    row.pending_results = null;
    row.lease_expires_at = new Date(Date.now() + Number(seconds || 90) * 1000).toISOString();
    row.updated_at = new Date().toISOString();
    return { rows: [clone(row)] };
  }

  if (upper.startsWith('UPDATE RUNS SET PENDING_RESULTS = $2')) {
    const [id, resultsRaw] = params;
    const row = store.runs.find((r) => r.id === id);
    if (!row) return { rows: [] };
    row.pending_results = parseJson(resultsRaw, []);
    row.updated_at = new Date().toISOString();
    return { rows: [clone(row)] };
  }

  if (upper.startsWith('UPDATE RUNS SET STATUS = $2, RESULT = $3, ERROR = $4')) {
    const [id, status, resultRaw, error] = params;
    const row = store.runs.find((r) => r.id === id);
    if (!row) return { rows: [] };
    row.status = status;
    row.result = resultRaw ? parseJson(resultRaw, null) : null;
    row.error = error || null;
    row.pending_tool_calls = null;
    row.pending_results = null;
    row.lease_expires_at = null;
    row.locked_by = null;
    row.updated_at = new Date().toISOString();
    return { rows: [clone(row)] };
  }

  if (upper.startsWith("UPDATE RUNS SET STATUS = 'CANCELLED'")) {
    const row = store.runs.find((r) => r.id === params[0]);
    if (!row) return { rows: [] };
    row.status = 'cancelled';
    row.cancel_requested = true;
    row.lease_expires_at = null;
    row.locked_by = null;
    row.updated_at = new Date().toISOString();
    return { rows: [clone(row)] };
  }

  // --- RUN_ACTIONS (idempotência das tool calls) ---
  if (upper.startsWith('INSERT INTO RUN_ACTIONS')) {
    const [runId, toolUseId, toolName, connector, action, resourceKey, inputRaw] = params;
    const exists = store.run_actions.some(
      (a) => a.run_id === runId && a.tool_use_id === toolUseId
    );
    if (!exists) {
      store.run_actions.push({
        run_id: runId,
        tool_use_id: toolUseId,
        tool_name: toolName,
        connector,
        action,
        resource_key: resourceKey,
        input: parseJson(inputRaw, {}),
        result: null,
        is_error: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }
    return { rows: [] };
  }

  if (upper.startsWith('SELECT * FROM RUN_ACTIONS WHERE RUN_ID = $1')) {
    const row = store.run_actions.find(
      (a) => a.run_id === params[0] && a.tool_use_id === params[1]
    );
    return { rows: row ? [clone(row)] : [] };
  }

  if (upper.startsWith('UPDATE RUN_ACTIONS SET RESULT = $3')) {
    const [runId, toolUseId, resultRaw, isError] = params;
    const row = store.run_actions.find(
      (a) => a.run_id === runId && a.tool_use_id === toolUseId
    );
    if (!row) return { rows: [] };
    row.result = resultRaw ? parseJson(resultRaw, null) : null;
    row.is_error = Boolean(isError);
    row.updated_at = new Date().toISOString();
    return { rows: [clone(row)] };
  }

  // --- AUDIT_LOG ---
  if (upper.startsWith('INSERT INTO AUDIT_LOG')) {
    const [runId, taskId, agentId, connector, action, resourceKey, success, detailRaw] = params;
    store.audit_log.push({
      id: auditSeq++,
      run_id: runId,
      task_id: taskId,
      agent_id: agentId,
      connector,
      action,
      resource_key: resourceKey,
      success,
      detail: detailRaw ? parseJson(detailRaw, null) : null,
      created_at: new Date().toISOString(),
    });
    return { rows: [] };
  }

  // --- DEVICE_JOBS ---
  if (upper.startsWith('INSERT INTO DEVICE_JOBS')) {
    const [runId, taskId, agentId, deviceName, action, resourceKey, payloadRaw] = params;
    const row = {
      id: crypto.randomUUID(),
      run_id: runId,
      task_id: taskId,
      agent_id: agentId,
      device_name: deviceName,
      action,
      resource_key: resourceKey,
      payload: parseJson(payloadRaw, {}),
      status: 'pending',
      result: null,
      created_at: new Date().toISOString(),
      claimed_at: null,
      finished_at: null,
    };
    store.device_jobs.push(row);
    return { rows: [clone(row)] };
  }

  if (upper.startsWith("UPDATE DEVICE_JOBS SET STATUS = 'CLAIMED'")) {
    const deviceName = params[0];
    const pending = store.device_jobs
      .filter((j) => j.device_name === deviceName && j.status === 'pending')
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    if (!pending.length) return { rows: [] };
    const job = pending[0];
    job.status = 'claimed';
    job.claimed_at = new Date().toISOString();
    return { rows: [clone(job)] };
  }

  if (upper.startsWith('UPDATE DEVICE_JOBS SET STATUS = $2')) {
    const [id, status, resultRaw] = params;
    const job = store.device_jobs.find((j) => j.id === id);
    if (!job) return { rows: [] };
    job.status = status;
    job.result = parseJson(resultRaw, {});
    job.finished_at = new Date().toISOString();
    return { rows: [clone(job)] };
  }

  if (upper === 'SELECT * FROM DEVICE_JOBS WHERE ID = $1') {
    const job = store.device_jobs.find((j) => j.id === params[0]);
    return { rows: job ? [clone(job)] : [] };
  }

  if (upper.startsWith('SELECT * FROM DEVICE_JOBS ORDER BY CREATED_AT DESC')) {
    const rows = [...store.device_jobs]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 50);
    return { rows: rows.map(clone) };
  }

  // --- WEBHOOK_EVENTS ---
  if (upper.startsWith('INSERT INTO WEBHOOK_EVENTS')) {
    const [deliveryId, event, action, repository, sender, summary, payloadRaw] = params;
    const row = {
      id: crypto.randomUUID(),
      delivery_id: deliveryId,
      event,
      action: action || null,
      repository: repository || null,
      sender: sender || null,
      summary: summary || '',
      payload: parseJson(payloadRaw, {}),
      created_at: new Date().toISOString(),
    };
    store.webhook_events.push(row);
    return {
      rows: [
        clone({
          id: row.id,
          delivery_id: row.delivery_id,
          event: row.event,
          action: row.action,
          repository: row.repository,
          sender: row.sender,
          summary: row.summary,
          created_at: row.created_at,
        }),
      ],
    };
  }

  if (upper.includes('FROM WEBHOOK_EVENTS ORDER BY CREATED_AT DESC')) {
    const rows = [...store.webhook_events]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 50)
      .map((r) => ({
        id: r.id,
        delivery_id: r.delivery_id,
        event: r.event,
        action: r.action,
        repository: r.repository,
        sender: r.sender,
        summary: r.summary,
        created_at: r.created_at,
      }));
    return { rows };
  }

  return { rows: [] };
}

let realPool = null;
let schemaReadyPromise = null;
let warnedMock = false;

async function ensureNeonSchema(pool) {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const fs = require('fs');
      const path = require('path');

      const migrationsDir = path.join(__dirname, '..', '..', 'migrations');
      if (!fs.existsSync(migrationsDir)) return;
      const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();

      const directUrl = process.env.DATABASE_URL_UNPOOLED;
      const { Pool } = require('@neondatabase/serverless');
      const migrationPool = directUrl ? new Pool({ connectionString: directUrl }) : pool;
      const client = await migrationPool.connect();
      try {
        // Registro de migrações aplicadas. Bancos antigos (criados antes
        // desta tabela) reaplicam 001/002/003 uma única vez — todas as
        // instruções são idempotentes.
        await client.query(
          `CREATE TABLE IF NOT EXISTS schema_migrations (
             version TEXT PRIMARY KEY,
             applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
           )`
        );

        // Serializa migrações concorrentes entre instâncias serverless.
        await client.query('SELECT pg_advisory_lock(2026121301)');
        try {
          const { rows } = await client.query('SELECT version FROM schema_migrations');
          const applied = new Set(rows.map((r) => r.version));

          for (const file of files) {
            if (applied.has(file)) continue;
            const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
            await client.query('BEGIN');
            try {
              await client.query(sql);
              await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
              await client.query('COMMIT');
            } catch (err) {
              await client.query('ROLLBACK').catch(() => {});
              throw err;
            }
          }
        } finally {
          await client.query('SELECT pg_advisory_unlock(2026121301)').catch(() => {});
        }
      } finally {
        client.release();
        if (directUrl && migrationPool !== pool) {
          await migrationPool.end().catch(() => {});
        }
      }
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

function getPool() {
  const dbUrl = process.env.DATABASE_URL;
  if (dbUrl) {
    if (!realPool) {
      const { Pool } = require('@neondatabase/serverless');
      realPool = new Pool({ connectionString: dbUrl });
    }
    return { pool: realPool, isNeon: true };
  }

  if (!warnedMock) {
    warnedMock = true;
    console.warn('[AI Studio] DATABASE_URL não configurada — usando banco em memória.');
  }

  return {
    pool: {
      query: mockQuery,
      connect: async () => ({
        query: mockQuery,
        release: () => {},
      }),
    },
    isNeon: false,
  };
}

async function query(text, params) {
  const { pool, isNeon } = getPool();
  if (isNeon) await ensureNeonSchema(pool);
  return pool.query(text, params);
}

async function withTransaction(fn) {
  const { pool, isNeon } = getPool();
  if (isNeon) await ensureNeonSchema(pool);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function getDbStatus() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    return { provider: 'memory', configured: false, connected: true };
  }
  try {
    const { pool } = getPool();
    await ensureNeonSchema(pool);
    await pool.query('SELECT 1');
    return { provider: 'neon', configured: true, connected: true };
  } catch (err) {
    return { provider: 'neon', configured: true, connected: false, error: err.message };
  }
}

module.exports = { getPool, query, withTransaction, getDbStatus };
