// =====================================================================
// Persistência de estados e sessões OAuth.
//
// Em produção (DATABASE_URL definido) usa Postgres — os dados sobrevivem
// a cold starts e são compartilhados entre instâncias da Vercel. Os
// tokens são criptografados com AES-256-GCM (src/utils/secure.js).
//
// Sem DATABASE_URL (testes/desenvolvimento) cai para memória, que é
// suficiente para o fluxo local.
// =====================================================================
const crypto = require('crypto');
const { query } = require('../db/pool');
const { encryptSecret, decryptSecret, sha256, timingSafeEqualStrings } = require('../utils/secure');

const DEFAULT_STATE_TTL_MS = 10 * 60 * 1000;
const DEFAULT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const memory = {
  states: new Map(),
  sessions: new Map(),
};

function usingDatabase() {
  return Boolean(process.env.DATABASE_URL);
}

function randomId(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

function pruneMemory(now = Date.now()) {
  for (const [key, entry] of memory.states) {
    if (entry.expiresAt <= now) memory.states.delete(key);
  }
  for (const [key, entry] of memory.sessions) {
    if (entry.expiresAt <= now) memory.sessions.delete(key);
  }
}

async function createOAuthState({ ttlMs = DEFAULT_STATE_TTL_MS } = {}) {
  const state = randomId(32);
  const nonce = randomId(32);
  const nonceHash = sha256(nonce);
  const expiresAt = new Date(Date.now() + ttlMs);

  if (usingDatabase()) {
    await query(
      `INSERT INTO oauth_states (state, provider, nonce_hash, expires_at)
       VALUES ($1, 'github', $2, $3)`,
      [state, nonceHash, expiresAt]
    );
    await query('DELETE FROM oauth_states WHERE expires_at < now()').catch(() => {});
  } else {
    pruneMemory();
    memory.states.set(state, { nonceHash, expiresAt: expiresAt.getTime() });
  }

  return { state, nonce };
}

// Consome o state (uso único). Retorna true só se ele existe, não expirou
// e o nonce do cookie confere em tempo constante.
async function consumeOAuthState(incomingState, cookieNonce) {
  if (!incomingState || !cookieNonce) return false;

  let entry = null;
  if (usingDatabase()) {
    const { rows } = await query(
      'DELETE FROM oauth_states WHERE state = $1 RETURNING nonce_hash, expires_at',
      [incomingState]
    );
    const row = rows[0];
    if (!row) return false;
    entry = { nonceHash: row.nonce_hash, expiresAt: new Date(row.expires_at).getTime() };
  } else {
    pruneMemory();
    entry = memory.states.get(incomingState) || null;
    memory.states.delete(incomingState);
  }

  if (!entry || entry.expiresAt <= Date.now()) return false;
  return timingSafeEqualStrings(sha256(cookieNonce), entry.nonceHash);
}

async function saveOAuthSession({ accessToken, refreshToken, user, ttlMs = DEFAULT_SESSION_TTL_MS }) {
  const id = randomId(32);
  const expiresAt = new Date(Date.now() + ttlMs);
  const encryptedToken = encryptSecret(accessToken);
  const encryptedRefresh = refreshToken ? encryptSecret(refreshToken) : null;
  const userInfo = user || null;

  if (usingDatabase()) {
    await query(
      `INSERT INTO oauth_sessions (id, provider, access_token, refresh_token, user_info, expires_at)
       VALUES ($1, 'github', $2, $3, $4, $5)`,
      [id, encryptedToken, encryptedRefresh, userInfo ? JSON.stringify(userInfo) : null, expiresAt]
    );
    await query('DELETE FROM oauth_sessions WHERE expires_at < now()').catch(() => {});
  } else {
    pruneMemory();
    memory.sessions.set(id, {
      accessToken,
      refreshToken: refreshToken || null,
      user: userInfo,
      expiresAt: expiresAt.getTime(),
    });
  }

  return { id, expiresAt };
}

async function getOAuthSession(id) {
  if (!id) return null;

  if (usingDatabase()) {
    const { rows } = await query(
      `SELECT id, access_token, refresh_token, user_info, expires_at
         FROM oauth_sessions
        WHERE id = $1 AND provider = 'github' AND expires_at > now()`,
      [id]
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      accessToken: decryptSecret(row.access_token),
      refreshToken: row.refresh_token ? decryptSecret(row.refresh_token) : null,
      user: row.user_info || null,
      expiresAt: new Date(row.expires_at).getTime(),
    };
  }

  pruneMemory();
  const entry = memory.sessions.get(id);
  return entry ? { id, ...entry } : null;
}

async function deleteOAuthSession(id) {
  if (!id) return;
  if (usingDatabase()) {
    await query('DELETE FROM oauth_sessions WHERE id = $1', [id]);
  } else {
    memory.sessions.delete(id);
  }
}

// Usada pelo conector GitHub quando a execução roda sem navegador
// (cron/worker): o hub é single-tenant, então a sessão conectada mais
// recente é a credencial do dono.
async function getLatestOAuthSession() {
  if (usingDatabase()) {
    const { rows } = await query(
      `SELECT id, access_token, refresh_token, user_info, expires_at
         FROM oauth_sessions
        WHERE provider = 'github' AND expires_at > now()
        ORDER BY updated_at DESC
        LIMIT 1`
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      accessToken: decryptSecret(row.access_token),
      refreshToken: row.refresh_token ? decryptSecret(row.refresh_token) : null,
      user: row.user_info || null,
      expiresAt: new Date(row.expires_at).getTime(),
    };
  }

  pruneMemory();
  let latest = null;
  for (const [id, entry] of memory.sessions) {
    if (!latest || entry.expiresAt > latest.expiresAt) latest = { id, ...entry };
  }
  return latest;
}

// Apenas para testes: limpa o fallback em memória.
function _resetMemoryStore() {
  memory.states.clear();
  memory.sessions.clear();
}

module.exports = {
  createOAuthState,
  consumeOAuthState,
  saveOAuthSession,
  getOAuthSession,
  deleteOAuthSession,
  getLatestOAuthSession,
  _resetMemoryStore,
};
