const crypto = require('node:crypto');
const { test } = require('node:test');
const assert = require('node:assert');
const { verifyGithubSignature, summarizeGithubEvent } = require('../src/routes/webhooks');
const {
  createOAuthState,
  consumeOAuthState,
  renderOAuthCallbackHtml,
  getRedirectUri,
} = require('../src/auth/githubOAuth');

test('valida assinatura HMAC SHA-256 do GitHub Webhook', () => {
  const secret = 'super-webhook-secret';
  const rawBody = Buffer.from(JSON.stringify({ zen: 'Responsive is better than fast.' }), 'utf8');
  const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

  assert.equal(verifyGithubSignature(rawBody, sig, secret), true);
  assert.equal(verifyGithubSignature(Buffer.from('{"zen":"tampered"}'), sig, secret), false);
  assert.equal(verifyGithubSignature(rawBody, 'sha256=invalid', secret), false);
  assert.equal(verifyGithubSignature(rawBody, undefined, secret), false);
});

test('gera resumo legível para eventos ping e push do GitHub', () => {
  assert.match(summarizeGithubEvent('ping', { zen: 'Keep it logically awesome.' }), /ping recebido/);
  assert.match(
    summarizeGithubEvent('push', {
      ref: 'refs/heads/main',
      commits: [{}, {}],
      repository: { full_name: 'luispess/AutoClo' },
      sender: { login: 'luispess' },
    }),
    /2 commit\(s\) em luispess\/AutoClo \(main\)/
  );
});

test('state OAuth é de uso único e vinculado ao nonce do navegador', async () => {
  const { state, nonce } = await createOAuthState();
  assert.equal(await consumeOAuthState(state, 'wrong-nonce'), false);
  const { state: s2, nonce: n2 } = await createOAuthState();
  assert.equal(await consumeOAuthState(s2, n2), true);
  assert.equal(await consumeOAuthState(s2, n2), false);
});

test('renderOAuthCallbackHtml escapa conteúdo contra XSS', () => {
  const html = renderOAuthCallbackHtml(false, { errorMessage: '<script>alert(1)</script>' });
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.equal(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), true);
});

test('getRedirectUri usa /api/auth/callback/github por padrão', () => {
  const prev = process.env.GITHUB_REDIRECT_URI;
  const prevApp = process.env.APP_URL;
  delete process.env.GITHUB_REDIRECT_URI;
  process.env.APP_URL = 'https://autoclo.vercel.app';
  assert.equal(getRedirectUri(), 'https://autoclo.vercel.app/api/auth/callback/github');
  if (prev !== undefined) process.env.GITHUB_REDIRECT_URI = prev;
  if (prevApp !== undefined) process.env.APP_URL = prevApp;
  else delete process.env.APP_URL;
});
