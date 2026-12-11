const express = require('express');
const fs = require('fs');
const path = require('path');

const router = express.Router();

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const CANDIDATE_PATHS = [
  path.join(ROOT_DIR, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
  path.join(ROOT_DIR, 'releases', 'agent-hub-android.apk'),
];

function findApk() {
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

router.get('/apk/status', (_req, res) => {
  const apk = findApk();
  if (!apk) {
    return res.json({ available: false, filename: 'agent-hub-android.apk', downloadPath: '/api/android/apk' });
  }
  return res.json({
    available: true,
    filename: 'agent-hub-android.apk',
    size: apk.size,
    updatedAt: apk.updatedAt,
    downloadPath: '/api/android/apk',
  });
});

router.get('/apk', (_req, res) => {
  const apk = findApk();
  if (!apk) {
    return res.status(404).json({ error: 'APK ainda não compilado neste servidor.' });
  }
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', 'attachment; filename="agent-hub-android.apk"');
  res.setHeader('Content-Length', String(apk.size));
  return fs.createReadStream(apk.path).pipe(res);
});

module.exports = router;
