const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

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
