#!/usr/bin/env node
// =====================================================================
// Exemplo de "agente local" para rodar no SEU computador (adapte para
// celular com Termux/Node, ou reescreva em outra linguagem — o contrato
// com o backend é só HTTP). Ele:
//   1. pergunta ao hub se há um job pendente para este dispositivo;
//   2. executa a ação (create/read/modify/delete/list) no sistema de
//      arquivos local, dentro de uma pasta raiz permitida;
//   3. devolve o resultado ao hub.
//
// Uso: HUB_URL=https://seu-backend.vercel.app DEVICE_BRIDGE_TOKEN=... \
//      DEVICE_NAME=meu-notebook ROOT_DIR=/home/voce/agent-hub-files \
//      node device-agent/local-bridge-example.js
// =====================================================================

const fs = require('fs/promises');
const path = require('path');

const HUB_URL = process.env.HUB_URL || 'http://localhost:3000';
const TOKEN = process.env.DEVICE_BRIDGE_TOKEN;
const DEVICE_NAME = process.env.DEVICE_NAME || 'meu-dispositivo';
const ROOT_DIR = process.env.ROOT_DIR || process.cwd();
const POLL_INTERVAL_MS = 2000;

if (!TOKEN) {
  console.error('Defina DEVICE_BRIDGE_TOKEN (o mesmo valor configurado no backend).');
  process.exit(1);
}

function safeResolve(resourceKey) {
  // Nunca deixa o caminho sair da pasta raiz permitida — proteção básica
  // contra um agente tentar escapar para fora do diretório liberado.
  const resolved = path.resolve(ROOT_DIR, `.${path.sep}${resourceKey}`);
  if (!resolved.startsWith(path.resolve(ROOT_DIR))) {
    throw new Error(`Caminho fora da pasta permitida (${ROOT_DIR}): ${resourceKey}`);
  }
  return resolved;
}

async function runJob(job) {
  const { action, resource_key: resourceKey, payload } = job;
  const fullPath = safeResolve(resourceKey);

  switch (action) {
    case 'list': {
      const entries = await fs.readdir(path.dirname(fullPath) === fullPath ? fullPath : fullPath, { withFileTypes: true }).catch(() => []);
      return { entries: entries.map((e) => ({ name: e.name, isDirectory: e.isDirectory() })) };
    }
    case 'read':
      return { content: await fs.readFile(fullPath, 'utf8') };
    case 'create':
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      if (payload.isFolder) {
        await fs.mkdir(fullPath, { recursive: true });
      } else {
        await fs.writeFile(fullPath, payload.content ?? '', 'utf8');
      }
      return { created: resourceKey };
    case 'modify':
      await fs.writeFile(fullPath, payload.content ?? '', 'utf8');
      return { modified: resourceKey };
    case 'delete':
      await fs.rm(fullPath, { recursive: true, force: true });
      return { deleted: resourceKey };
    default:
      throw new Error(`Ação não suportada pelo agente local: ${action}`);
  }
}

async function loop() {
  for (;;) {
    try {
      const res = await fetch(`${HUB_URL}/api/device/jobs/next?device=${encodeURIComponent(DEVICE_NAME)}`, {
        headers: { Authorization: `Bearer ${TOKEN}` },
      });
      const { job } = await res.json();
      if (job) {
        console.log(`Executando job ${job.id}: ${job.action} ${job.resource_key}`);
        try {
          const result = await runJob(job);
          await submitResult(job.id, true, result);
        } catch (err) {
          console.error('Job falhou:', err.message);
          await submitResult(job.id, false, { error: err.message });
        }
        continue; // tenta buscar o próximo job imediatamente
      }
    } catch (err) {
      console.error('Erro ao consultar o hub:', err.message);
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
}

async function submitResult(jobId, success, result) {
  await fetch(`${HUB_URL}/api/device/jobs/${jobId}/result`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ success, result }),
  });
}

console.log(`Agente local "${DEVICE_NAME}" conectando em ${HUB_URL}, pasta raiz: ${ROOT_DIR}`);
loop();
