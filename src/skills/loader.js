// CRUD de skills (habilidades reutilizáveis: instruções + ferramentas liberadas).
const { query } = require('../db/pool');

async function createSkill({ name, description = '', instructions = '', allowedTools = [] }) {
  const { rows } = await query(
    `INSERT INTO skills (name, description, instructions, allowed_tools)
     VALUES ($1,$2,$3,$4) RETURNING *`,
    [name, description, instructions, JSON.stringify(allowedTools)]
  );
  return rows[0];
}

async function listSkills() {
  const { rows } = await query('SELECT * FROM skills ORDER BY created_at DESC');
  return rows;
}

async function getSkill(id) {
  const { rows } = await query('SELECT * FROM skills WHERE id = $1', [id]);
  return rows[0] || null;
}

async function updateSkill(id, fields) {
  const allowed = ['name', 'description', 'instructions', 'allowed_tools'];
  const sets = [];
  const values = [];
  let i = 1;
  for (const key of allowed) {
    if (fields[key] !== undefined) {
      sets.push(`${key} = $${i}`);
      values.push(key === 'allowed_tools' ? JSON.stringify(fields[key]) : fields[key]);
      i++;
    }
  }
  if (!sets.length) return getSkill(id);
  values.push(id);
  const { rows } = await query(`UPDATE skills SET ${sets.join(', ')} WHERE id = $${i} RETURNING *`, values);
  return rows[0] || null;
}

async function deleteSkill(id) {
  await query('DELETE FROM skills WHERE id = $1', [id]);
}

// Monta o bloco de texto que vai para o system prompt do agente, combinando
// o system_prompt dele com as instruções de cada skill atribuída.
function buildSystemPrompt(agent, skills) {
  const parts = [agent.system_prompt || ''];
  if (skills && skills.length) {
    parts.push('\n\n# Habilidades (skills) ativadas para você:\n');
    for (const s of skills) {
      parts.push(`## ${s.name}\n${s.description}\n${s.instructions}\n`);
    }
  }
  return parts.join('\n').trim();
}

module.exports = { createSkill, listSkills, getSkill, updateSkill, deleteSkill, buildSystemPrompt };
