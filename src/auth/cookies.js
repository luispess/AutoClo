// Cookies de sessão/OAuth. Em HTTPS usamos SameSite=None + Secure
// (necessário para o popup de OAuth e para o app Capacitor); em
// desenvolvimento local (http) usamos Lax para o navegador aceitar.
function isHttpsRequest(req) {
  if (process.env.VERCEL) return true;
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  return false;
}

function cookieOptions(req, { maxAge, path = '/' } = {}) {
  const secure = isHttpsRequest(req);
  return {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path,
    ...(maxAge ? { maxAge } : {}),
  };
}

module.exports = { isHttpsRequest, cookieOptions };
