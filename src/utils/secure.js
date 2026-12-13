// =====================================================================
// Primitivas de segurança usadas pela sessão do painel e pelo OAuth.
//
// Importante: nada aqui pode depender de estado em memória. Na Vercel
// cada requisição pode cair em uma instância diferente, então a chave
// precisa ser derivada de um segredo estável do ambiente.
// =====================================================================
const crypto = require('crypto');

const SESSION_COOKIE_NAME = 'hub_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function baseSecretFor(label) {
  const dedicated = process.env['TOKEN_ENCRYPTION_KEY'];
  const jwt = process.env['JWT_SECRET'];
  const hub = process.env['HUB_API_TOKEN'];
  // Sessão prioriza JWT_SECRET; tokens OAuth priorizam a chave dedicada.
  if (label === 'oauth-token') return dedicated || jwt || hub || '';
  return jwt || dedicated || hub || '';
}

function hasStableSecret() {
  return Boolean(process.env['JWT_SECRET'] || process.env['TOKEN_ENCRYPTION_KEY'] || process.env['HUB_API_TOKEN']);
}

// Deriva chaves diferentes para finalidades diferentes (sessão x OAuth),
// evitando reutilizar a mesma chave para HMAC e AES-GCM.
function deriveKey(label) {
  const secret = baseSecretFor(label);
  if (!secret) return null;
  return crypto.createHash('sha256').update(`${label}:${secret}`, 'utf8').digest();
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

// Compara sempre em tempo constante, inclusive quando os tamanhos diferem.
// Valores ausentes nunca são iguais (evita token vazio == token vazio).
function timingSafeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ha = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hb = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

function signWithKey(payload, key) {
  return crypto.createHmac('sha256', key).update(payload, 'utf8').digest('base64url');
}

// Cookie de sessão stateless e assinado (HMAC-SHA256):
//   v1.<issuedAt>.<nonce>.<assinatura>
// Não guarda o HUB_API_TOKEN no navegador e sobrevive a cold starts.
function createSessionValue({ ttlMs = SESSION_TTL_MS } = {}) {
  const key = deriveKey('session');
  if (!key) throw new Error('JWT_SECRET (ou HUB_API_TOKEN) não configurado para assinar a sessão.');
  const issuedAt = Date.now();
  const nonce = crypto.randomBytes(18).toString('base64url');
  const payload = `v1.${issuedAt}.${nonce}`;
  return {
    value: `${payload}.${signWithKey(payload, key)}`,
    issuedAt,
    expiresAt: new Date(issuedAt + ttlMs),
  };
}

function verifySessionValue(value, { now = Date.now(), ttlMs = SESSION_TTL_MS } = {}) {
  if (typeof value !== 'string') return { valid: false, reason: 'missing' };
  const parts = value.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return { valid: false, reason: 'malformed' };
  const [, issuedRaw, nonce, signature] = parts;
  const issuedAt = Number(issuedRaw);
  if (!Number.isFinite(issuedAt) || !nonce || !signature) return { valid: false, reason: 'malformed' };

  const key = deriveKey('session');
  if (!key) return { valid: false, reason: 'no-secret' };

  const expected = signWithKey(`v1.${issuedRaw}.${nonce}`, key);
  if (!timingSafeEqualStrings(signature, expected)) return { valid: false, reason: 'bad-signature' };

  // Tolera pequenos desvios de relógio entre instâncias.
  if (issuedAt > now + 60_000) return { valid: false, reason: 'future' };
  if (now - issuedAt > ttlMs) return { valid: false, reason: 'expired' };
  return { valid: true, issuedAt, expiresAt: issuedAt + ttlMs };
}

// Criptografia dos tokens OAuth guardados no Postgres (AES-256-GCM).
function encryptSecret(plainText) {
  const key = deriveKey('oauth-token');
  if (!key) throw new Error('JWT_SECRET (ou HUB_API_TOKEN) não configurado para criptografar tokens.');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

function decryptSecret(value) {
  if (typeof value !== 'string') throw new Error('Token criptografado inválido.');
  const parts = value.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') throw new Error('Token criptografado inválido.');
  const [, ivRaw, tagRaw, ciphertextRaw] = parts;
  const key = deriveKey('oauth-token');
  if (!key) throw new Error('JWT_SECRET (ou HUB_API_TOKEN) não configurado.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivRaw, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagRaw, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextRaw, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

module.exports = {
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  hasStableSecret,
  sha256,
  timingSafeEqualStrings,
  createSessionValue,
  verifySessionValue,
  encryptSecret,
  decryptSecret,
};
