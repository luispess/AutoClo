import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';

export const PHONE_DIRECTORIES = [
  { id: 'DOCUMENTS', label: 'Documentos (Documents)', value: Directory.Documents },
  { id: 'EXTERNAL_STORAGE', label: 'Armazenamento compartilhado (/sdcard)', value: Directory.ExternalStorage },
  { id: 'DATA', label: 'Pasta privada do app', value: Directory.Data },
];

export function isNativeAndroid() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function normalizeDevicePath(rawPath = '') {
  if (typeof rawPath !== 'string') throw new Error('Caminho inválido.');
  const cleaned = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (cleaned.includes('\0')) throw new Error('Caminho contém caractere nulo inválido.');
  const segments = cleaned ? cleaned.split('/') : [];
  if (segments.some((s) => s === '.' || s === '..')) {
    throw new Error('Caminho não pode conter "." ou "..".');
  }
  return segments.join('/');
}

export async function checkPhoneStoragePermissions() {
  if (!Capacitor.isNativePlatform()) {
    return { publicStorage: 'web', native: false };
  }
  const status = await Filesystem.checkPermissions();
  return { ...status, native: true };
}

export async function requestPhoneStoragePermissions() {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('Permissão nativa de pastas só está disponível ao executar o APK no Android.');
  }
  return Filesystem.requestPermissions();
}

export async function listPhoneDir(directory, relativePath = '') {
  const path = normalizeDevicePath(relativePath);
  const res = await Filesystem.readdir({ directory, path });
  return (res.files || []).map((entry) => ({
    name: entry.name,
    type: entry.type,
    size: entry.size ?? null,
    uri: entry.uri || null,
  }));
}

export async function readPhoneFile(directory, relativePath) {
  const path = normalizeDevicePath(relativePath);
  const res = await Filesystem.readFile({
    directory,
    path,
    encoding: Encoding.UTF8,
  });
  return typeof res.data === 'string' ? res.data : '';
}

export async function writePhoneFile(directory, relativePath, content = '') {
  const path = normalizeDevicePath(relativePath);
  return Filesystem.writeFile({
    directory,
    path,
    data: String(content),
    encoding: Encoding.UTF8,
    recursive: true,
  });
}

export async function createPhoneFolder(directory, relativePath) {
  const path = normalizeDevicePath(relativePath);
  return Filesystem.mkdir({
    directory,
    path,
    recursive: true,
  });
}

export async function deletePhoneEntry(directory, relativePath, isDirectory = false) {
  const path = normalizeDevicePath(relativePath);
  if (isDirectory) {
    return Filesystem.rmdir({ directory, path, recursive: true });
  }
  return Filesystem.deleteFile({ directory, path });
}

export async function executePhoneBridgeJob(directory, job) {
  const { action, resource_key: resourceKey, payload = {} } = job;
  const targetPath = normalizeDevicePath(resourceKey || '');
  switch (action) {
    case 'list':
      return { entries: await listPhoneDir(directory, targetPath) };
    case 'read':
      return { content: await readPhoneFile(directory, targetPath) };
    case 'create':
      if (payload.isFolder) {
        await createPhoneFolder(directory, targetPath);
      } else {
        await writePhoneFile(directory, targetPath, payload.content ?? '');
      }
      return { created: targetPath };
    case 'modify':
      await writePhoneFile(directory, targetPath, payload.content ?? '');
      return { modified: targetPath };
    case 'delete': {
      const parent = targetPath.includes('/') ? targetPath.split('/').slice(0, -1).join('/') : '';
      const baseName = targetPath.includes('/') ? targetPath.split('/').pop() : targetPath;
      const entries = await listPhoneDir(directory, parent).catch(() => []);
      const found = entries.find((e) => e.name === baseName);
      await deletePhoneEntry(directory, targetPath, found?.type === 'directory');
      return { deleted: targetPath };
    }
    default:
      throw new Error(`Ação não suportada no dispositivo: ${action}`);
  }
}
