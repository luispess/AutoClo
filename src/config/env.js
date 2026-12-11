require('dotenv').config();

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

module.exports = {
  databaseUrl: required('DATABASE_URL'),
  hubApiToken: required('HUB_API_TOKEN'),
  jwtSecret: required('JWT_SECRET', 'dev-secret-change-me'),
  deviceBridgeToken: required('DEVICE_BRIDGE_TOKEN'),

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

  google: {
    clientId: required('GOOGLE_CLIENT_ID'),
    clientSecret: required('GOOGLE_CLIENT_SECRET'),
    redirectUri: required('GOOGLE_REDIRECT_URI'),
  },
  github: {
    token: required('GITHUB_TOKEN'),
  },

  // quantos passos (chamadas ao modelo) o motor dá por requisição HTTP antes
  // de pausar e devolver controle — importante por causa do limite de tempo
  // de execução das funções serverless da Vercel.
  maxStepsPerRequest: Number(required('MAX_STEPS_PER_REQUEST', 6)),
};
