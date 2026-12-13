const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { createApp } = require('../src/app');

test('AndroidManifest inclui permissões de modificação de pastas e arquivos', () => {
  const manifest = fs.readFileSync(
    path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'AndroidManifest.xml'),
    'utf8'
  );
  assert.equal(manifest.includes('android.permission.INTERNET'), true);
  assert.equal(manifest.includes('android.permission.READ_EXTERNAL_STORAGE'), true);
  assert.equal(manifest.includes('android.permission.WRITE_EXTERNAL_STORAGE'), true);
  assert.equal(manifest.includes('android.permission.MANAGE_EXTERNAL_STORAGE'), true);
  assert.equal(manifest.includes('android:requestLegacyExternalStorage="true"'), true);
});

test('workflow do GitHub Actions e mobileFilesystem existem e validam traversal', () => {
  const workflow = fs.readFileSync(
    path.join(__dirname, '..', '.github', 'workflows', 'build-android-apk.yml'),
    'utf8'
  );
  assert.equal(workflow.includes('./gradlew assembleDebug'), true);
  assert.equal(workflow.includes('app-debug.apk'), true);

  const mobileFsSrc = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'utils', 'mobileFilesystem.js'),
    'utf8'
  );
  assert.equal(mobileFsSrc.includes('normalizeDevicePath'), true);
  assert.equal(mobileFsSrc.includes("s === '..'"), true);
});

async function withServer(fn) {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    return await fn(`http://127.0.0.1:${port}`);
  } finally {
    server.close();
  }
}

test('APK publicado em URL estável é anunciado e redirecionado', async () => {
  const prev = process.env.ANDROID_APK_URL;
  process.env.ANDROID_APK_URL = 'https://github.com/luispess/AutoClo/releases/download/android/app-debug.apk';
  try {
    await withServer(async (base) => {
      const stRes = await fetch(`${base}/api/android/apk/status`);
      assert.equal(stRes.status, 200);
      const st = await stRes.json();
      assert.equal(st.available, true);
      assert.equal(st.source, 'external');
      assert.equal(st.downloadPath, '/api/android/apk');

      const apkRes = await fetch(`${base}/api/android/apk`, { redirect: 'manual' });
      assert.equal(apkRes.status, 302);
      assert.equal(apkRes.headers.get('location'), process.env.ANDROID_APK_URL);
    });
  } finally {
    if (prev === undefined) delete process.env.ANDROID_APK_URL;
    else process.env.ANDROID_APK_URL = prev;
  }
});

test('sem APK local nem ANDROID_APK_URL, status é unavailable (sem 500)', async () => {
  const prev = process.env.ANDROID_APK_URL;
  delete process.env.ANDROID_APK_URL;
  try {
    await withServer(async (base) => {
      const stRes = await fetch(`${base}/api/android/apk/status`);
      assert.equal(stRes.status, 200);
      const st = await stRes.json();
      assert.equal(st.available, false);
      assert.ok(st.hint);

      const apkRes = await fetch(`${base}/api/android/apk`);
      assert.equal(apkRes.status, 404);
    });
  } finally {
    if (prev !== undefined) process.env.ANDROID_APK_URL = prev;
  }
});
