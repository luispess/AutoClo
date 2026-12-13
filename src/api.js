// Cliente simples da API do Agent Hub Backend. A URL do backend fica no
// localStorage; no navegador a credencial é o cookie httpOnly de sessão.
// No app nativo (Capacitor) o Bearer continua salvo como fallback, porque
// WebViews costumam bloquear cookies de terceiros.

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

function isNativePlatform() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function saveConnection(conn) {
  const payload = { hubUrl: conn.hubUrl };
  // Web: a credencial é o cookie httpOnly, nunca o localStorage.
  // Android/Capacitor: o WebView bloqueia cookies de terceiros com
  // frequência, então mantemos o Bearer como fallback nativo.
  if (isNativePlatform() && conn.token) payload.token = conn.token;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

export function clearConnection() {
  localStorage.removeItem(STORAGE_KEY);
}

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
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
    const code = data && typeof data === 'object' ? data.code : undefined;
    throw new ApiError(message, res.status, code);
  }
  return data;
}

export const api = {
  health: () => request('/api/health', { skipAuth: true }),
  healthDeep: () => request('/api/health/deep'),

  auth: {
    // Troca o HUB_API_TOKEN por um cookie httpOnly. O token não fica
    // salvo no localStorage.
    login: (token) => request('/api/auth/session', { method: 'POST', body: { token }, skipAuth: true }),
    status: () => request('/api/auth/session', { skipAuth: true }),
    logout: () => request('/api/auth/session', { method: 'DELETE', skipAuth: true }),
  },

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
    list: (taskId) => request(`/api/runs?taskId=${encodeURIComponent(taskId)}`),
    create: (taskId) => request('/api/runs', { method: 'POST', body: { taskId } }),
    get: (id) => request(`/api/runs/${id}`),
    step: (id) => request(`/api/runs/${id}/step`, { method: 'POST', withGoogleToken: true }),
    cancel: (id) => request(`/api/runs/${id}/cancel`, { method: 'POST' }),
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
