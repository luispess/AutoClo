// =====================================================================
// Modelo de permissões: decide se UM agente, numa tarefa específica,
// pode executar uma ação (create/read/modify/delete/list) sobre um
// recurso (arquivo/pasta/repo/caminho) de um conector.
// =====================================================================

const ACTIONS = ['create', 'read', 'modify', 'delete', 'list'];
const CONNECTORS = ['google_drive', 'github', 'device_bridge', 'r2'];

class PermissionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PermissionError';
    this.status = 403;
    this.publicMessage = message;
  }
}

// `agent.permissions` é o padrão global do agente (ex.: { create:true, modify:true, delete:false, connectors:['google_drive'] }).
// `task.resource_scope` é uma lista de regras específicas da tarefa, cada uma podendo
// restringir ainda mais: { connector, pathPrefix, actions: ['read','modify'] }.
function isActionAllowed({ agent, task, connector, action, resourceKey }) {
  if (!ACTIONS.includes(action)) {
    throw new PermissionError(`Ação desconhecida: ${action}`);
  }

  const perms = agent.permissions || {};
  const allowedConnectors = perms.connectors || [];
  if (!allowedConnectors.includes(connector)) {
    return { allowed: false, reason: `Agente "${agent.name}" não tem o conector "${connector}" liberado.` };
  }

  // Regra global do agente (create/modify são true por padrão; delete é false por padrão —
  // precisa ser liberado explicitamente, por ser destrutivo).
  if (action === 'create' && perms.create === false) {
    return { allowed: false, reason: `Agente "${agent.name}" não tem permissão global para criar arquivos.` };
  }
  if (action === 'modify' && perms.modify === false) {
    return { allowed: false, reason: `Agente "${agent.name}" não tem permissão global para modificar arquivos.` };
  }
  if (action === 'delete' && perms.delete !== true) {
    return { allowed: false, reason: `Agente "${agent.name}" não tem permissão global para excluir. Libere "delete: true" explicitamente.` };
  }

  // Se a tarefa define um escopo de recursos, a ação só é permitida dentro dele.
  const scope = task && Array.isArray(task.resource_scope) ? task.resource_scope : [];
  if (scope.length > 0) {
    const matches = scope.some((rule) => {
      if (rule.connector !== connector) return false;
      if (rule.pathPrefix && !resourceKey.startsWith(rule.pathPrefix)) return false;
      if (Array.isArray(rule.actions) && !rule.actions.includes(action)) return false;
      return true;
    });
    if (!matches) {
      return {
        allowed: false,
        reason: `O recurso "${resourceKey}" está fora do escopo desta tarefa para a ação "${action}". ` +
          `Isso também evita que o agente mexa em arquivos de outras tarefas/agentes.`,
      };
    }
  }

  return { allowed: true };
}

function assertActionAllowed(ctx) {
  const check = isActionAllowed(ctx);
  if (!check.allowed) {
    throw new PermissionError(check.reason);
  }
}

module.exports = { ACTIONS, CONNECTORS, isActionAllowed, assertActionAllowed, PermissionError };
