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

test('endpoint /api/android/apk entrega o APK compilado com content-type válido', async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const stRes = await fetch(`${base}/api/android/apk/status`);
    assert.equal(stRes.status, 200);
    const st = await stRes.json();
    assert.equal(st.available, true);
    assert.ok(st.size > 1000000);

    const apkRes = await fetch(`${base}/api/android/apk`);
    assert.equal(apkRes.status, 200);
    assert.equal(apkRes.headers.get('content-type'), 'application/vnd.android.package-archive');
    const buf = Buffer.from(await apkRes.arrayBuffer());
    assert.equal(buf[0], 0x50); // 'P'
    assert.equal(buf[1], 0x4b); // 'K'
  } finally {
    server.close();
  }
});
