require('dotenv').config();

function required(name, fallback = undefined) {
  const v = process.env[name] ?? fallback;
  return v;
}

module.exports = {
  databaseUrl: required('DATABASE_URL'),
  hubApiToken: required('HUB_API_TOKEN'),
  jwtSecret: required('JWT_SECRET', 'dev-secret-change-me'),
  deviceBridgeToken: required('DEVICE_BRIDGE_TOKEN'),

  providers: {
    anthropic: {
      apiKey: required('ANTHROPIC_API_KEY'),
      model: required('ANTHROPIC_MODEL', 'claude-sonnet-4-5-20250929'),
    },
    gemini: {
      apiKey: required('GEMINI_API_KEY'),
      model: required('GEMINI_MODEL', 'gemini-2.5-pro'),
    },
    deepseek: {
      apiKey: required('DEEPSEEK_API_KEY'),
      model: required('DEEPSEEK_MODEL', 'deepseek-chat'),
    },
    openai_compatible: {
      apiKey: required('OPENAI_COMPAT_API_KEY'),
      baseUrl: required('OPENAI_COMPAT_BASE_URL'),
      model: required('OPENAI_COMPAT_MODEL'),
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
