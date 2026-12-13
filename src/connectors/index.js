// =====================================================================
// Executor central de ações de conector. Todo acesso a arquivo que um
// agente faz passa por aqui, nesta ordem:
//   1) permissão (o agente pode isso, nesta tarefa, neste recurso?)
//   2) lock (mais ninguém está mexendo neste recurso agora?)
//   3) execução real no conector
//   4) auditoria (grava o que aconteceu, mesmo se deu erro)
//   5) libera o lock
// =====================================================================

const { assertActionAllowed } = require('./permissions');
const { acquireLock, releaseLock } = require('../tasks/locks');
const { logAudit } = require('../utils/audit');
const googleDrive = require('./googleDrive');
const github = require('./github');
const localBridge = require('./localBridge');
const r2 = require('./r2');

async function performAction({ agent, task, run, connector, action, resourceKey, args, runtimeContext }) {
  assertActionAllowed({ agent, task, connector, action, resourceKey });

  const needsLock = action === 'create' || action === 'modify' || action === 'delete';
  if (needsLock) {
    await acquireLock({ resourceKey: `${connector}:${resourceKey}`, taskId: task.id, agentId: agent.id });
  }

  let success = false;
  let result;
  try {
    result = await dispatch({ connector, action, resourceKey, args, agent, task, run, runtimeContext });
    success = true;
    return result;
  } finally {
    await logAudit({
      runId: run && run.id,
      taskId: task.id,
      agentId: agent.id,
      connector,
      action,
      resourceKey,
      success,
      detail: success ? undefined : { note: 'ver logs do servidor para o erro completo' },
    });
    if (needsLock) {
      await releaseLock({ resourceKey: `${connector}:${resourceKey}`, taskId: task.id });
    }
  }
}

async function dispatch({ connector, action, resourceKey, args, agent, task, run, runtimeContext }) {
  switch (connector) {
    case 'google_drive':
      return dispatchGoogleDrive(action, resourceKey, args, runtimeContext);
    case 'github':
      return dispatchGithub(action, resourceKey, args, runtimeContext);
    case 'device_bridge':
      return dispatchDeviceBridge(action, resourceKey, args, agent, task, run);
    case 'r2':
      return dispatchR2(action, resourceKey, args);
    default:
      throw new Error(`Conector desconhecido: ${connector}`);
  }
}

async function dispatchR2(action, resourceKey, args = {}) {
  switch (action) {
    case 'list':
      return r2.listObjects({ prefix: args.prefix ?? resourceKey, maxKeys: args.maxKeys });
    case 'read':
      return r2.readObject({ key: resourceKey });
    case 'create':
    case 'modify':
      return r2.putObject({
        key: resourceKey,
        content: args.content ?? '',
        contentType: args.contentType || 'text/plain; charset=utf-8',
        isBase64: Boolean(args.isBase64),
      });
    case 'delete':
      return r2.deleteObject({ key: resourceKey });
    default:
      throw new Error(`Ação não suportada no R2: ${action}`);
  }
}

async function dispatchGoogleDrive(action, resourceKey, args = {}, runtimeContext = {}) {
  const accessToken = args.accessToken || runtimeContext.googleAccessToken;
  if (!accessToken) throw new Error('Google Drive: accessToken ausente (faça login com o Google na aba Drive ou Conexão).');
  switch (action) {
    case 'list':
      return googleDrive.listFiles({ accessToken, query: args.query });
    case 'read':
      return googleDrive.readFile({ accessToken, fileId: resourceKey });
    case 'create':
      return args.isFolder
        ? googleDrive.createFolder({ accessToken, name: args.name, parents: args.parents })
        : googleDrive.createFile({ accessToken, name: args.name, mimeType: args.mimeType, content: args.content, parents: args.parents });
    case 'modify':
      return googleDrive.modifyFile({ accessToken, fileId: resourceKey, content: args.content, mimeType: args.mimeType });
    case 'delete':
      return googleDrive.trashFile({ accessToken, fileId: resourceKey });
    default:
      throw new Error(`Ação não suportada no Google Drive: ${action}`);
  }
}

async function dispatchGithub(action, resourceKey, args = {}, runtimeContext = {}) {
  const { getLatestOAuthSession } = require('../oauth/store');
  let token = args.token || runtimeContext.githubAccessToken;
  if (!token) {
    // Execução sem navegador (cron): usa a sessão OAuth persistida mais
    // recente. Hub single-tenant, então essa é a credencial do dono.
    const session = await getLatestOAuthSession().catch(() => null);
    token = session?.accessToken;
  }
  if (!token) token = process.env.GITHUB_TOKEN;
  if (!token) {
    throw new Error(
      'GitHub: nenhuma credencial disponível. Conecte sua conta GitHub na aba Conexão ou defina GITHUB_TOKEN.'
    );
  }
  const [owner, repo, ...pathParts] = resourceKey.split('/');
  const path = pathParts.join('/');
  switch (action) {
    case 'read':
      return github.getFile({ token, owner, repo, path, ref: args.ref });
    case 'create':
    case 'modify':
      return github.putFile({ token, owner, repo, path, content: args.content, message: args.message, branch: args.branch, sha: args.sha });
    case 'delete':
      return github.deleteFile({ token, owner, repo, path, message: args.message, branch: args.branch, sha: args.sha });
    default:
      throw new Error(`Ação não suportada no GitHub: ${action}`);
  }
}

// Para computador/celular: enfileira o job e espera o agente local responder.
async function dispatchDeviceBridge(action, resourceKey, args, agent, task, run) {
  const job = await localBridge.enqueueJob({
    runId: run && run.id,
    taskId: task.id,
    agentId: agent.id,
    deviceName: args.deviceName,
    action,
    resourceKey,
    payload: args,
  });
  const finished = await localBridge.waitForJob({ jobId: job.id, timeoutMs: args.timeoutMs || 25000 });
  if (finished.status === 'pending' || finished.status === 'claimed') {
    return {
      pending: true,
      jobId: finished.id,
      note:
        'O dispositivo ainda não respondeu (pode estar offline/fechado). Consulte novamente mais tarde ' +
        `com GET /api/device/jobs/${finished.id} ou peça para o agente local verificar.`,
    };
  }
  if (finished.status === 'failed') {
    throw new Error(`Job do dispositivo falhou: ${JSON.stringify(finished.result)}`);
  }
  return finished.result;
}

module.exports = { performAction };
