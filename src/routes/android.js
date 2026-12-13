const express = require('express');
const fs = require('fs');
const path = require('path');

const router = express.Router();

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const CANDIDATE_PATHS = [
  path.join(ROOT_DIR, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
  path.join(ROOT_DIR, 'releases', 'agent-hub-android.apk'),
];

function externalApkUrl() {
  const raw = process.env.ANDROID_APK_URL;
  if (!raw || !raw.trim()) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

function findLocalApk() {
  for (const p of CANDIDATE_PATHS) {
    try {
      const stat = fs.statSync(p);
      if (stat.isFile() && stat.size > 0) {
        return { path: p, size: stat.size, updatedAt: stat.mtime.toISOString() };
      }
    } catch {
      // ignora caminho inexistente
    }
  }
  return null;
}

// Preferência: URL estável publicada (GitHub Releases, Vercel Blob, R2).
// O binário não é versionado no repositório, então na Vercel o caminho
// local nunca existe — a URL externa é o caminho suportado em produção.
function getApkInfo() {
  const external = externalApkUrl();
  if (external) {
    return {
      available: true,
      source: 'external',
      filename: 'agent-hub-android.apk',
      downloadPath: '/api/android/apk',
      externalUrl: external,
    };
  }

  const apk = findLocalApk();
  if (!apk) {
    return {
      available: false,
      source: 'none',
      filename: 'agent-hub-android.apk',
      downloadPath: '/api/android/apk',
      hint: 'Publique o APK em uma URL estável e defina ANDROID_APK_URL (ou rode o build local para android/app/build/outputs/apk/debug/app-debug.apk).',
    };
  }

  return {
    available: true,
    source: 'local',
    filename: 'agent-hub-android.apk',
    size: apk.size,
    updatedAt: apk.updatedAt,
    downloadPath: '/api/android/apk',
  };
}

router.get('/apk/status', (_req, res) => {
  const { externalUrl, ...info } = getApkInfo();
  res.json(info);
});

router.get('/apk', (_req, res) => {
  const info = getApkInfo();
  if (!info.available) {
    return res.status(404).json({
      error: 'APK ainda não publicado. Defina ANDROID_APK_URL no servidor.',
    });
  }

  if (info.source === 'external') {
    return res.redirect(302, info.externalUrl);
  }

  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', 'attachment; filename="agent-hub-android.apk"');
  res.setHeader('Content-Length', String(info.size));
  return fs.createReadStream(CANDIDATE_PATHS.find((p) => fs.existsSync(p))).pipe(res);
});

module.exports = { router, getApkInfo };
