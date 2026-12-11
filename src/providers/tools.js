// =====================================================================
// Definição única das "ferramentas" (tools) que os agentes podem chamar.
// Cada provedor (Grok, Gemini, DeepSeek, Cloudflare Workers AI, OpenRouter) recebe essa
// mesma lista convertida para o formato que ele espera — assim uma
// skill nova, ou uma nova permissão, vale para todos os agentes sem
// duplicar código por provedor.
// =====================================================================

const TOOLS = [
  {
    name: 'file_action',
    description:
      'Cria, lê, modifica, exclui ou lista arquivos/pastas em um conector ' +
      '(google_drive, github, device_bridge ou r2 para R2 Object Storage). ' +
      'Sempre passa por checagem de permissão e por um lock, para não conflitar com outro agente.',
    input_schema: {
      type: 'object',
      properties: {
        connector: { type: 'string', enum: ['google_drive', 'github', 'device_bridge', 'r2'] },
        action: { type: 'string', enum: ['create', 'read', 'modify', 'delete', 'list'] },
        resource_key: {
          type: 'string',
          description:
            'Identificador do recurso: fileId (Google Drive), "owner/repo/caminho/arquivo" (GitHub), ' +
            'chave do objeto no bucket (r2), ou caminho de arquivo na máquina (device_bridge).',
        },
        args: {
          type: 'object',
          description:
            'Parâmetros extras dependentes da ação/conector: name, mimeType, content, parents, isFolder ' +
            '(google_drive); token, message, branch, sha, ref (github); content, contentType, prefix (r2); deviceName, content (device_bridge).',
        },
      },
      required: ['connector', 'action', 'resource_key'],
    },
  },
  {
    name: 'finish_task',
    description:
      'Chame esta ferramenta quando a tarefa estiver concluída (ou quando precisar travar e pedir ' +
      'input humano). Encerra a execução e grava o resultado final.',
    input_schema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['done', 'waiting_input', 'failed'] },
        summary: { type: 'string', description: 'Resumo do que foi feito (ou do que falta/bloqueia).' },
      },
      required: ['status', 'summary'],
    },
  },
];

// Filtra as tools pelas skills atribuídas ao agente (cada skill libera um
// subconjunto de `allowed_tools`; sem nenhuma skill, o agente só tem `finish_task`).
function toolsForAgent(skills) {
  const allowedNames = new Set(['finish_task']);
  for (const skill of skills || []) {
    for (const name of skill.allowed_tools || []) allowedNames.add(name);
  }
  return TOOLS.filter((t) => allowedNames.has(t.name));
}

module.exports = { TOOLS, toolsForAgent };
