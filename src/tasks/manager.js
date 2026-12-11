// CRUD de projetos e tarefas, incluindo checagem de dependências
// (uma tarefa só pode começar a rodar depois que as que ela depende
// estiverem "done" — outra camada de isolamento/ordem entre agentes).
const { query } = require('../db/pool');

async function createProject({ name, description = '' }) {
  const { rows } = await query('INSERT INTO projects (name, description) VALUES ($1,$2) RETURNING *', [name, description]);
  return rows[0];
}

async function listProjects() {
  const { rows } = await query('SELECT * FROM projects ORDER BY created_at DESC');
  return rows;
}

async function createTask({ projectId, agentId, title, instructions, resourceScope = [], dependsOn = [] }) {
  const { rows } = await query(
    `INSERT INTO tasks (project_id, agent_id, title, instructions, resource_scope, depends_on)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [projectId, agentId, title, instructions, JSON.stringify(resourceScope), dependsOn]
  );
  return rows[0];
}

async function listTasks(projectId) {
  const { rows } = await query(
    projectId ? 'SELECT * FROM tasks WHERE project_id = $1 ORDER BY created_at ASC' : 'SELECT * FROM tasks ORDER BY created_at ASC',
    projectId ? [projectId] : []
  );
  return rows;
}

async function getTask(id) {
  const { rows } = await query('SELECT * FROM tasks WHERE id = $1', [id]);
  return rows[0] || null;
}

async function setTaskStatus(id, status) {
  const { rows } = await query('UPDATE tasks SET status = $2, updated_at = now() WHERE id = $1 RETURNING *', [id, status]);
  return rows[0] || null;
}

// Verifica se todas as dependências de uma tarefa já terminaram ('done').
// Isso evita que o agente B comece antes do agente A terminar o que B precisa.
async function dependenciesSatisfied(task) {
  if (!task.depends_on || task.depends_on.length === 0) return true;
  const { rows } = await query('SELECT id, status FROM tasks WHERE id = ANY($1::uuid[])', [task.depends_on]);
  return rows.every((r) => r.status === 'done');
}

module.exports = { createProject, listProjects, createTask, listTasks, getTask, setTaskStatus, dependenciesSatisfied };
