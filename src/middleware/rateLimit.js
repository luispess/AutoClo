// Rate limit simples em memória (por instância). Na Vercel isso não é um
// limite global, mas já evita força bruta trivial contra o token do hub.
const buckets = new Map();

function rateLimit({ windowMs = 60_000, max = 20, keyPrefix = 'rl' } = {}) {
  return function rateLimitMiddleware(req, res, next) {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();

    if (buckets.size > 5_000) {
      for (const [k, b] of buckets) {
        if (b.resetAt <= now) buckets.delete(k);
      }
    }

    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count++;

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - bucket.count)));
    if (bucket.count > max) {
      res.setHeader('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)));
      return res.status(429).json({ error: 'Muitas tentativas. Tente novamente em instantes.' });
    }
    return next();
  };
}

module.exports = { rateLimit };
