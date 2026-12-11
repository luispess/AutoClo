// CRUD de agentes + suas skills atribuídas.
const { query } = require('../db/pool');

async function createAgent({ name, provider, model, systemPrompt = '', permissions }) {
  const { rows } = await query(
    `INSERT INTO agents (name, provider, model, system_prompt, permissions)
     VALUES ($1,$2,$3,$4, COALESCE($5, '{"create":true,"modify":true,"delete":false,"connectors":[]}'::jsonb))
     RETURNING *`,
    [name, provider, model, systemPrompt, permissions ? JSON.stringify(permissions) : null]
  );
  return rows[0];
}

async function listAgents() {
  const { rows } = await query('SELECT * FROM agents ORDER BY created_at DESC');
  return rows;
}

async function getAgent(id) {
  const { rows } = await query('SELECT * FROM agents WHERE id = $1', [id]);
  return rows[0] || null;
}

async function updateAgent(id, fields) {
  const allowed = ['name', 'provider', 'model', 'system_prompt', 'permissions', 'is_active'];
  const sets = [];
  const values = [];
  let i = 1;
  for (const key of allowed) {
    if (fields[key] !== undefined) {
      sets.push(`${key} = $${i}`);
      values.push(key === 'permissions' ? JSON.stringify(fields[key]) : fields[key]);
      i++;
    }
  }
  if (!sets.length) return getAgent(id);
  values.push(id);
  const { rows } = await query(
    `UPDATE agents SET ${sets.join(', ')}, updated_at = now() WHERE id = $${i} RETURNING *`,
    values
  );
  return rows[0] || null;
}

async function deleteAgent(id) {
  await query('DELETE FROM agents WHERE id = $1', [id]);
}

async function assignSkill(agentId, skillId) {
  await query(
    'INSERT INTO agent_skills (agent_id, skill_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
    [agentId, skillId]
  );
}

async function unassignSkill(agentId, skillId) {
  await query('DELETE FROM agent_skills WHERE agent_id = $1 AND skill_id = $2', [agentId, skillId]);
}

async function getAgentSkills(agentId) {
  const { rows } = await query(
    `SELECT s.* FROM skills s
     JOIN agent_skills a ON a.skill_id = s.id
     WHERE a.agent_id = $1`,
    [agentId]
  );
  return rows;
}

module.exports = {
  createAgent, listAgents, getAgent, updateAgent, deleteAgent,
  assignSkill, unassignSkill, getAgentSkills,
};
