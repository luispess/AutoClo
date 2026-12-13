const {
  createOAuthState,
  consumeOAuthState,
  saveOAuthSession,
  getOAuthSession,
  deleteOAuthSession,
} = require('../oauth/store');

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutos
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias

const STATE_COOKIE_NAME = 'oauth_state_nonce';
const SESSION_COOKIE_NAME = 'oauth_session';
const CALLBACK_PATH = '/api/auth/callback/github';
const PRODUCTION_APP_URL = 'https://autoclo.vercel.app';

function getAppUrl() {
  const raw =
    process.env['APP_URL'] ||
    (process.env['VERCEL'] ? PRODUCTION_APP_URL : 'http://localhost:3000');
  return raw.replace(/\/+$/, '');
}

function getExpectedOrigins() {
  const origins = new Set([PRODUCTION_APP_URL]);
  try {
    origins.add(new URL(getAppUrl()).origin);
  } catch {
    // ignore malformed APP_URL
  }
  if (process.env['VERCEL_URL']) {
    origins.add(`https://${process.env['VERCEL_URL']}`);
  }
  return origins;
}

function isAllowedRequestOrigin(originHeader) {
  if (!originHeader) return false;
  return getExpectedOrigins().has(originHeader);
}

function getRedirectUri() {
  const explicit = process.env['GITHUB_REDIRECT_URI'];
  if (explicit && explicit.trim()) return explicit.trim().replace(/\/+$/, '');
  return `${getAppUrl()}${CALLBACK_PATH}`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderOAuthCallbackHtml(success, { errorMessage, login, installationId } = {}) {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Falha na autenticação com o GitHub.' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');

  const titleText = success
    ? installationId
      ? 'GitHub App instalado'
      : 'GitHub conectado com sucesso'
    : 'Falha ao conectar GitHub';

  let detailText = '';
  if (success) {
    if (login) {
      detailText = `Conta @${escapeHtml(login)} autenticada no Agent Hub.`;
    } else if (installationId) {
      detailText = `Instalação #${escapeHtml(installationId)} concluída no Agent Hub.`;
    } else {
      detailText = 'Autenticação concluída. Você já pode fechar esta janela.';
    }
  } else {
    detailText = escapeHtml(errorMessage || 'Não foi possível validar o retorno do GitHub.');
  }

  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(titleText)} — Agent Hub</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        background: #0f1115;
        color: #e7e9ee;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      }
      .card {
        max-width: 440px;
        width: 100%;
        background: #171a21;
        border: 1px solid #2a2f3a;
        border-radius: 12px;
        padding: 24px;
        text-align: center;
      }
      .status {
        display: inline-block;
        padding: 4px 10px;
        border-radius: 999px;
        font-size: 12px;
        margin-bottom: 12px;
        border: 1px solid ${success ? '#3ddc97' : '#ff5c7a'};
        color: ${success ? '#3ddc97' : '#ff5c7a'};
      }
      h1 { font-size: 19px; margin: 0 0 10px; }
      p { color: #9aa1b1; font-size: 14px; line-height: 1.5; margin: 0 0 18px; }
      a {
        display: inline-block;
        background: #4f6fe0;
        color: #fff;
        text-decoration: none;
        padding: 10px 18px;
        border-radius: 8px;
        font-size: 14px;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="status">${success ? 'Conectado' : 'Erro'}</div>
      <h1>${escapeHtml(titleText)}</h1>
      <p>${detailText}</p>
      <a href="/">Voltar para o Agent Hub</a>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else if (${success ? 'true' : 'false'}) {
          setTimeout(function () { window.location.href = '/'; }, 1200);
        }
      })();
    </script>
  </body>
</html>`;
}

module.exports = {
  STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  STATE_TTL_MS,
  SESSION_TTL_MS,
  CALLBACK_PATH,
  PRODUCTION_APP_URL,
  getAppUrl,
  getExpectedOrigins,
  isAllowedRequestOrigin,
  getRedirectUri,
  createOAuthState,
  consumeOAuthState,
  saveOAuthSession,
  getOAuthSession,
  deleteOAuthSession,
  renderOAuthCallbackHtml,
};
