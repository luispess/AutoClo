// =====================================================================
// Conector do Cloudflare R2 Object Storage (API S3-compatível).
// =====================================================================
const {
  S3Client,
  ListObjectsV2Command,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
} = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

function getR2Config() {
  const accountId = process.env['R2_ACCOUNT_ID'] || process.env['CLOUDFLARE_ACCOUNT_ID'] || '';
  const accessKeyId = process.env['R2_ACCESS_KEY_ID'] || '';
  const secretAccessKey = process.env['R2_SECRET_ACCESS_KEY'] || '';
  const bucket = process.env['R2_BUCKET'] || '';
  const endpoint =
    (process.env['R2_ENDPOINT'] || '').trim() ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');
  const publicUrl = (process.env['R2_PUBLIC_URL'] || '').trim().replace(/\/+$/, '');

  const missing = [];
  if (!endpoint) missing.push('R2_ACCOUNT_ID (ou R2_ENDPOINT)');
  if (!accessKeyId) missing.push('R2_ACCESS_KEY_ID');
  if (!secretAccessKey) missing.push('R2_SECRET_ACCESS_KEY');
  if (!bucket) missing.push('R2_BUCKET');

  return {
    configured: missing.length === 0,
    missing,
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
    endpoint,
    publicUrl,
  };
}

function getR2Status() {
  const cfg = getR2Config();
  return {
    configured: cfg.configured,
    missing: cfg.missing,
    bucket: cfg.bucket || null,
    endpoint: cfg.endpoint || null,
    publicUrl: cfg.publicUrl || null,
  };
}

function normalizeObjectKey(rawKey) {
  if (typeof rawKey !== 'string') {
    const err = new Error('Chave do objeto (key) deve ser uma string.');
    err.status = 400;
    err.publicMessage = err.message;
    throw err;
  }
  const key = rawKey.replace(/^\/+/, '').trim();
  if (!key || key.includes('\0')) {
    const err = new Error('Chave do objeto (key) inválida.');
    err.status = 400;
    err.publicMessage = err.message;
    throw err;
  }
  const segments = key.split('/');
  if (segments.some((s) => s === '..' || s === '.')) {
    const err = new Error('Chave do objeto (key) não pode conter "." ou "..".');
    err.status = 400;
    err.publicMessage = err.message;
    throw err;
  }
  return key;
}

function createR2Client() {
  const cfg = getR2Config();
  if (!cfg.configured) {
    const err = new Error(
      `Cloudflare R2 não configurado. Defina: ${cfg.missing.join(', ')}.`
    );
    err.status = 500;
    err.publicMessage = err.message;
    throw err;
  }
  const client = new S3Client({
    region: 'auto',
    endpoint: cfg.endpoint,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });
  return { client, cfg };
}

async function listObjects({ prefix = '', maxKeys = 100 } = {}) {
  const { client, cfg } = createR2Client();
  const cleanPrefix = prefix ? normalizeObjectKey(prefix) : undefined;
  const cmd = new ListObjectsV2Command({
    Bucket: cfg.bucket,
    Prefix: cleanPrefix,
    MaxKeys: Math.min(Number(maxKeys) || 100, 1000),
  });
  const out = await client.send(cmd);
  const objects = (out.Contents || []).map((item) => ({
    key: item.Key,
    size: item.Size || 0,
    etag: item.ETag ? item.ETag.replace(/"/g, '') : null,
    lastModified: item.LastModified ? item.LastModified.toISOString() : null,
    publicUrl: cfg.publicUrl ? `${cfg.publicUrl}/${encodeURI(item.Key)}` : null,
  }));
  return { bucket: cfg.bucket, objects, isTruncated: Boolean(out.IsTruncated) };
}

function isTextContentType(contentType = '') {
  const lower = contentType.toLowerCase();
  return (
    lower.startsWith('text/') ||
    lower.includes('json') ||
    lower.includes('xml') ||
    lower.includes('javascript') ||
    lower.includes('typescript') ||
    lower.includes('yaml') ||
    lower.includes('csv') ||
    lower === ''
  );
}

async function readObject({ key }) {
  const cleanKey = normalizeObjectKey(key);
  const { client, cfg } = createR2Client();
  const out = await client.send(
    new GetObjectCommand({
      Bucket: cfg.bucket,
      Key: cleanKey,
    })
  );
  const bytes = await out.Body.transformToByteArray();
  const buf = Buffer.from(bytes);
  const contentType = out.ContentType || 'application/octet-stream';
  const asText = isTextContentType(contentType);

  return {
    key: cleanKey,
    contentType,
    size: buf.length,
    etag: out.ETag ? out.ETag.replace(/"/g, '') : null,
    lastModified: out.LastModified ? out.LastModified.toISOString() : null,
    encoding: asText ? 'utf8' : 'base64',
    content: asText ? buf.toString('utf8') : buf.toString('base64'),
  };
}

async function putObject({ key, content = '', contentType = 'text/plain; charset=utf-8', isBase64 = false }) {
  const cleanKey = normalizeObjectKey(key);
  const { client, cfg } = createR2Client();
  const body = isBase64
    ? Buffer.from(String(content), 'base64')
    : Buffer.from(String(content), 'utf8');

  const out = await client.send(
    new PutObjectCommand({
      Bucket: cfg.bucket,
      Key: cleanKey,
      Body: body,
      ContentType: contentType,
    })
  );

  return {
    key: cleanKey,
    bucket: cfg.bucket,
    size: body.length,
    etag: out.ETag ? out.ETag.replace(/"/g, '') : null,
    publicUrl: cfg.publicUrl ? `${cfg.publicUrl}/${encodeURI(cleanKey)}` : null,
  };
}

async function deleteObject({ key }) {
  const cleanKey = normalizeObjectKey(key);
  const { client, cfg } = createR2Client();
  await client.send(
    new DeleteObjectCommand({
      Bucket: cfg.bucket,
      Key: cleanKey,
    })
  );
  return { deleted: true, key: cleanKey, bucket: cfg.bucket };
}

async function getSignedDownloadUrl({ key, expiresIn = 300 }) {
  const cleanKey = normalizeObjectKey(key);
  const { client, cfg } = createR2Client();
  const url = await getSignedUrl(
    client,
    new GetObjectCommand({ Bucket: cfg.bucket, Key: cleanKey }),
    { expiresIn: Math.min(Math.max(Number(expiresIn) || 300, 30), 3600) }
  );
  return { key: cleanKey, url, expiresIn };
}

module.exports = {
  getR2Config,
  getR2Status,
  normalizeObjectKey,
  listObjects,
  readObject,
  putObject,
  deleteObject,
  getSignedDownloadUrl,
};
