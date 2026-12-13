const express = require('express');
const {
  CALLBACK_PATH,
  PRODUCTION_APP_URL,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  STATE_COOKIE_NAME,
  STATE_TTL_MS,
  consumeOAuthState,
  createOAuthState,
  deleteOAuthSession,
  getAppUrl,
  getOAuthSession,
  getRedirectUri,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveOAuthSession,
} = require('../auth/githubOAuth');
const { cookieOptions } = require('../auth/cookies');
const { requireHubToken } = require('../middleware/auth');

const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_USER_URL = 'https://api.github.com/user';

const router = express.Router();

// 1. Gera a URL oficial do GitHub OAuth e grava cookie de nonce vinculado ao navegador.
router.get('/github/url', requireHubToken, async (req, res) => {
  const clientId = process.env['GITHUB_CLIENT_ID'];
  if (!clientId) {
    return res.status(500).json({
      error: 'GITHUB_CLIENT_ID não configurado no servidor (Settings > Secrets / .env).',
    });
  }

  let state;
  let nonce;
  try {
    ({ state, nonce } = await createOAuthState({ ttlMs: STATE_TTL_MS }));
  } catch (err) {
    return res.status(500).json({
      error: `Não foi possível iniciar o OAuth do GitHub: ${err.message}`,
    });
  }
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...cookieOptions(req, { maxAge: STATE_TTL_MS, path: CALLBACK_PATH }),
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri(),
    scope: 'repo read:user',
    state,
  });

  res.json({
    url: `${GITHUB_AUTHORIZE_URL}?${params.toString()}`,
    redirectUri: getRedirectUri(),
  });
});

// 2. Página/rota de redirecionamento e callback do GitHub (com e sem barra final).
router.get(['/callback/github', '/callback/github/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const errorDesc =
    typeof req.query['error_description'] === 'string' ? req.query['error_description'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const installationId =
    typeof req.query['installation_id'] === 'string' && /^\d+$/.test(req.query['installation_id'])
      ? req.query['installation_id']
      : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME];

  res.clearCookie(STATE_COOKIE_NAME, cookieOptions(req, { path: CALLBACK_PATH }));

  if (error) {
    return res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, { errorMessage: errorDesc || error }));
  }

  // Suporta redirecionamento direto de Setup URL de GitHub App quando não há OAuth code
  if (!code && installationId) {
    return res
      .status(200)
      .type('html')
      .send(renderOAuthCallbackHtml(true, { installationId }));
  }

  let stateValid = false;
  try {
    stateValid = await consumeOAuthState(state, stateNonce);
  } catch (err) {
    console.error('GitHub OAuth state error:', err);
  }

  if (!code || !stateValid) {
    return res
      .status(400)
      .type('html')
      .send(
        renderOAuthCallbackHtml(false, {
          errorMessage: 'Estado OAuth inválido ou expirado. Tente conectar novamente.',
        })
      );
  }

  const clientId = process.env['GITHUB_CLIENT_ID'] || '';
  const clientSecret = process.env['GITHUB_CLIENT_SECRET'] || '';
  if (!clientId || !clientSecret) {
    return res
      .status(500)
      .type('html')
      .send(
        renderOAuthCallbackHtml(false, {
          errorMessage: 'GITHUB_CLIENT_ID ou GITHUB_CLIENT_SECRET não configurado no servidor.',
        })
      );
  }

  try {
    const tokenResp = await fetch(GITHUB_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: getRedirectUri(),
      }),
    });

    const tokenData = await tokenResp.json().catch(() => ({}));
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Falha ao trocar code por token.');
    }

    let user = null;
    try {
      const userResp = await fetch(GITHUB_USER_URL, {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'AutoClo-Agent-Hub',
        },
      });
      if (userResp.ok) {
        const rawUser = await userResp.json();
        user = {
          login: rawUser.login,
          name: rawUser.name || rawUser.login,
          avatar_url: rawUser.avatar_url,
          html_url: rawUser.html_url,
        };
      }
    } catch {
      // Perfil é informativo; não falha autenticação se falhar
    }

    const { id: sessionId } = await saveOAuthSession({
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      user,
      ttlMs: SESSION_TTL_MS,
    });

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...cookieOptions(req, { maxAge: SESSION_TTL_MS }),
    });

    return res.status(200).type('html').send(renderOAuthCallbackHtml(true, { login: user?.login }));
  } catch (err) {
    console.error('GitHub OAuth callback error:', err);
    return res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, { errorMessage: err.message || 'Falha na autenticação.' }));
  }
});

// 3. Status atual da conexão GitHub + URLs oficiais para configurar no GitHub App.
router.get('/github/status', requireHubToken, async (req, res, next) => {
  try {
    const sid = req.cookies?.[SESSION_COOKIE_NAME];
    const session = await getOAuthSession(sid);
    const currentAppUrl = getAppUrl();

    res.json({
      connected: Boolean(session),
      user: session ? session.user : null,
      urls: {
        callbackUrl: `${currentAppUrl}${CALLBACK_PATH}`,
        webhookUrl: `${currentAppUrl}/api/webhooks/github`,
        productionCallbackUrl: `${PRODUCTION_APP_URL}${CALLBACK_PATH}`,
        productionWebhookUrl: `${PRODUCTION_APP_URL}/api/webhooks/github`,
      },
      configured: {
        clientId: Boolean(process.env['GITHUB_CLIENT_ID']),
        clientSecret: Boolean(process.env['GITHUB_CLIENT_SECRET']),
        webhookSecret: Boolean(process.env['GITHUB_WEBHOOK_SECRET']),
        personalToken: Boolean(process.env['GITHUB_TOKEN']),
      },
    });
  } catch (err) {
    next(err);
  }
});

// 4. Logout com validação estrita de Origin (proteção CSRF para SameSite=None).
router.post('/github/logout', requireHubToken, async (req, res, next) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    return res.status(403).json({ error: 'Origem não permitida.' });
  }
  try {
    const sid = req.cookies?.[SESSION_COOKIE_NAME];
    await deleteOAuthSession(sid);
    res.clearCookie(SESSION_COOKIE_NAME, cookieOptions(req));
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
