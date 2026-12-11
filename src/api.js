// Cliente simples da API do Agent Hub Backend. URL e token ficam salvos
// no localStorage do navegador (configurados na tela de Conexão) — nada
// disso passa por nenhum servidor além do próprio backend que você hospedou.

import { Capacitor } from '@capacitor/core';
import { getGoogleDriveAccessToken } from './auth/googleDriveAuth.js';

const STORAGE_KEY = 'agent-hub:connection';

function getDefaultHubUrl() {
  if (typeof window === 'undefined') return '';
  if (Capacitor.isNativePlatform()) return 'https://autoclo.vercel.app';
  return window.location.origin;
}

export function getConnection() {
  const defaultUrl = getDefaultHubUrl();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : { hubUrl: defaultUrl, token: '' };
  } catch {
    return { hubUrl: defaultUrl, token: '' };
  }
}

export function saveConnection(conn) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(conn));
}

export function clearConnection() {
  localStorage.removeItem(STORAGE_KEY);
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(path, { method = 'GET', body, skipAuth = false, withGoogleToken = false, customToken = '' } = {}) {
  const { hubUrl, token } = getConnection();
  const baseUrl = (hubUrl || getDefaultHubUrl()).replace(/\/$/, '');
  if (!baseUrl) throw new ApiError('Configure a URL do backend na tela de Conexão.', 0);

  const headers = { 'content-type': 'application/json' };
  if (customToken) {
    headers.Authorization = `Bearer ${customToken}`;
  } else if (!skipAuth && token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (withGoogleToken) {
    const googleToken = getGoogleDriveAccessToken();
    if (googleToken) {
      headers['X-Google-Access-Token'] = googleToken;
    }
  }

  let res;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw new ApiError(`Não foi possível conectar em ${hubUrl}. Verifique a URL e o CORS. (${err.message})`, 0);
  }

  if (res.status === 204) return null;

  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json().catch(() => null) : await res.text();

  if (!res.ok) {
    const message = (data && data.error) || `Erro ${res.status} ao chamar ${path}`;
    throw new ApiError(message, res.status);
  }
  return data;
}

export const api = {
  health: () => request('/api/health', { skipAuth: true }),

  github: {
    status: () => request('/api/auth/github/status', { skipAuth: true }),
    authUrl: () => request('/api/auth/github/url', { skipAuth: true }),
    logout: () => request('/api/auth/github/logout', { method: 'POST', skipAuth: true }),
    webhookEvents: () => request('/api/webhooks/github/events'),
  },

  agents: {
    list: () => request('/api/agents'),
    get: (id) => request(`/api/agents/${id}`),
    create: (data) => request('/api/agents', { method: 'POST', body: data }),
    update: (id, data) => request(`/api/agents/${id}`, { method: 'PATCH', body: data }),
    remove: (id) => request(`/api/agents/${id}`, { method: 'DELETE' }),
    assignSkill: (id, skillId) => request(`/api/agents/${id}/skills/${skillId}`, { method: 'POST' }),
    unassignSkill: (id, skillId) => request(`/api/agents/${id}/skills/${skillId}`, { method: 'DELETE' }),
  },

  skills: {
    list: () => request('/api/skills'),
    create: (data) => request('/api/skills', { method: 'POST', body: data }),
    update: (id, data) => request(`/api/skills/${id}`, { method: 'PATCH', body: data }),
    remove: (id) => request(`/api/skills/${id}`, { method: 'DELETE' }),
  },

  projects: {
    list: () => request('/api/projects'),
    create: (data) => request('/api/projects', { method: 'POST', body: data }),
    tasks: (projectId) => request(`/api/projects/${projectId}/tasks`),
  },

  tasks: {
    get: (id) => request(`/api/tasks/${id}`),
    create: (data) => request('/api/tasks', { method: 'POST', body: data }),
    assign: (id, agentId) => request(`/api/tasks/${id}/assign`, { method: 'PATCH', body: { agentId } }),
  },

  runs: {
    create: (taskId) => request('/api/runs', { method: 'POST', body: { taskId } }),
    get: (id) => request(`/api/runs/${id}`),
    step: (id) => request(`/api/runs/${id}/step`, { method: 'POST', withGoogleToken: true }),
  },

  deviceJobs: {
    list: () => request('/api/device-jobs'),
    claimNext: (deviceName, deviceToken) =>
      request(`/api/device/jobs/next?device=${encodeURIComponent(deviceName)}`, {
        skipAuth: true,
        customToken: deviceToken,
      }),
    submitResult: (jobId, success, result, deviceToken) =>
      request(`/api/device/jobs/${encodeURIComponent(jobId)}/result`, {
        method: 'POST',
        body: { success, result },
        skipAuth: true,
        customToken: deviceToken,
      }),
  },

  storage: {
    status: () => request('/api/storage/status'),
    list: (prefix = '') => request(`/api/storage/objects?prefix=${encodeURIComponent(prefix)}`),
    read: (key) => request(`/api/storage/object?key=${encodeURIComponent(key)}`),
    signedUrl: (key) => request(`/api/storage/object?key=${encodeURIComponent(key)}&signed=1`),
    put: (data) => request('/api/storage/objects', { method: 'POST', body: data }),
    remove: (key) => request(`/api/storage/object?key=${encodeURIComponent(key)}`, { method: 'DELETE' }),
  },

  drive: {
    about: () => request('/api/drive/about', { withGoogleToken: true }),
    list: (search = '') => request(`/api/drive/files?search=${encodeURIComponent(search)}`, { withGoogleToken: true }),
    read: (fileId) => request(`/api/drive/files/${encodeURIComponent(fileId)}`, { withGoogleToken: true }),
    create: (data) => request('/api/drive/files', { method: 'POST', body: data, withGoogleToken: true }),
    modify: (fileId, data) => request(`/api/drive/files/${encodeURIComponent(fileId)}`, { method: 'PATCH', body: data, withGoogleToken: true }),
    trash: (fileId) => request(`/api/drive/files/${encodeURIComponent(fileId)}`, { method: 'DELETE', withGoogleToken: true }),
  },

  android: {
    apkStatus: () => request('/api/android/apk/status', { skipAuth: true }),
  },
};
