const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '..', '..', '.env.local') });
dotenv.config({ path: path.resolve(__dirname, '..', '..', '.env') });

function required(name, fallback = undefined) {
  const v = process.env[name] ?? fallback;
  return v;
}

const cloudflareAccountId = required('CLOUDFLARE_ACCOUNT_ID');
const cloudflareBaseUrl =
  required('CLOUDFLARE_BASE_URL') ||
  (cloudflareAccountId
    ? `https://api.cloudflare.com/client/v4/accounts/${cloudflareAccountId}/ai/v1`
    : undefined);

const r2AccountId = required('R2_ACCOUNT_ID') || cloudflareAccountId;
const r2Endpoint =
  required('R2_ENDPOINT') ||
  (r2AccountId ? `https://${r2AccountId}.r2.cloudflarestorage.com` : undefined);

module.exports = {
  appUrl: required('APP_URL'),
  databaseUrl: required('DATABASE_URL'),
  databaseUrlUnpooled: required('DATABASE_URL_UNPOOLED'),
  hubApiToken: required('HUB_API_TOKEN'),
  jwtSecret: required('JWT_SECRET'),
  tokenEncryptionKey: required('TOKEN_ENCRYPTION_KEY'),
  deviceBridgeToken: required('DEVICE_BRIDGE_TOKEN'),
  cronSecret: required('CRON_SECRET'),
  androidApkUrl: required('ANDROID_APK_URL'),

  providers: {
    grok: {
      apiKey: required('GROK_API_KEY'),
      baseUrl: required('GROK_BASE_URL', 'https://api.x.ai/v1'),
      model: required('GROK_MODEL', 'grok-3'),
    },
    gemini: {
      apiKey: required('GEMINI_API_KEY'),
      model: required('GEMINI_MODEL', 'gemini-2.5-pro'),
    },
    deepseek: {
      apiKey: required('DEEPSEEK_API_KEY'),
      baseUrl: required('DEEPSEEK_BASE_URL', 'https://api.deepseek.com'),
      model: required('DEEPSEEK_MODEL', 'deepseek-chat'),
    },
    cloudflare_workers: {
      apiKey: required('CLOUDFLARE_API_TOKEN'),
      accountId: cloudflareAccountId,
      baseUrl: cloudflareBaseUrl,
      model: required('CLOUDFLARE_MODEL', '@cf/meta/llama-3.3-70b-instruct-fp8-fast'),
    },
    openrouter: {
      apiKey: required('OPENROUTER_API_KEY'),
      baseUrl: required('OPENROUTER_BASE_URL', 'https://openrouter.ai/api/v1'),
      model: required('OPENROUTER_MODEL', 'openrouter/auto'),
    },
  },

  r2: {
    accountId: r2AccountId,
    accessKeyId: required('R2_ACCESS_KEY_ID'),
    secretAccessKey: required('R2_SECRET_ACCESS_KEY'),
    bucket: required('R2_BUCKET'),
    endpoint: r2Endpoint,
    publicUrl: required('R2_PUBLIC_URL'),
  },

  google: {
    clientId: required('GOOGLE_CLIENT_ID'),
    clientSecret: required('GOOGLE_CLIENT_SECRET'),
    redirectUri: required('GOOGLE_REDIRECT_URI'),
  },
  github: {
    token: required('GITHUB_TOKEN'),
    clientId: required('GITHUB_CLIENT_ID'),
    clientSecret: required('GITHUB_CLIENT_SECRET'),
    redirectUri: required('GITHUB_REDIRECT_URI'),
    webhookSecret: required('GITHUB_WEBHOOK_SECRET'),
  },

  // quantos passos (chamadas ao modelo) o motor dá por requisição HTTP antes
  // de pausar e devolver controle — importante por causa do limite de tempo
  // de execução das funções serverless da Vercel.
  maxStepsPerRequest: Number(required('MAX_STEPS_PER_REQUEST', 3)),
};
