const env = require('../config/env');
const gemini = require('./gemini');
const openaiCompatible = require('./openaiCompatible');

const VALID_PROVIDERS = ['grok', 'gemini', 'deepseek', 'cloudflare_workers', 'openrouter'];

// Resolve o adaptador + credenciais a partir do registro do agente no banco.
// `agent.provider` é um dos: 'grok' | 'gemini' | 'deepseek' | 'cloudflare_workers' | 'openrouter'.
function resolveProvider(agent) {
  switch (agent.provider) {
    case 'grok':
      return {
        adapter: openaiCompatible,
        call: (args) =>
          openaiCompatible.step({
            apiKey: env.providers.grok.apiKey,
            baseUrl: env.providers.grok.baseUrl,
            model: agent.model || env.providers.grok.model,
            providerLabel: 'Grok (xAI)',
            apiKeyEnvName: 'GROK_API_KEY',
            baseUrlEnvName: 'GROK_BASE_URL',
            ...args,
          }),
      };
    case 'gemini':
      return {
        adapter: gemini,
        call: (args) =>
          gemini.step({
            apiKey: env.providers.gemini.apiKey,
            model: agent.model || env.providers.gemini.model,
            ...args,
          }),
      };
    case 'deepseek':
      return {
        adapter: openaiCompatible,
        call: (args) =>
          openaiCompatible.step({
            apiKey: env.providers.deepseek.apiKey,
            baseUrl: env.providers.deepseek.baseUrl,
            model: agent.model || env.providers.deepseek.model,
            providerLabel: 'DeepSeek',
            apiKeyEnvName: 'DEEPSEEK_API_KEY',
            baseUrlEnvName: 'DEEPSEEK_BASE_URL',
            ...args,
          }),
      };
    case 'cloudflare_workers':
      return {
        adapter: openaiCompatible,
        call: (args) =>
          openaiCompatible.step({
            apiKey: env.providers.cloudflare_workers.apiKey,
            baseUrl: env.providers.cloudflare_workers.baseUrl,
            model: agent.model || env.providers.cloudflare_workers.model,
            providerLabel: 'Cloudflare Workers AI',
            apiKeyEnvName: 'CLOUDFLARE_API_TOKEN',
            baseUrlEnvName: 'CLOUDFLARE_ACCOUNT_ID ou CLOUDFLARE_BASE_URL',
            ...args,
          }),
      };
    case 'openrouter':
      return {
        adapter: openaiCompatible,
        call: (args) =>
          openaiCompatible.step({
            apiKey: env.providers.openrouter.apiKey,
            baseUrl: env.providers.openrouter.baseUrl,
            model: agent.model || env.providers.openrouter.model,
            providerLabel: 'OpenRouter',
            apiKeyEnvName: 'OPENROUTER_API_KEY',
            baseUrlEnvName: 'OPENROUTER_BASE_URL',
            extraHeaders: { 'X-Title': 'Agent Hub' },
            ...args,
          }),
      };
    default:
      throw new Error(`Provedor desconhecido: ${agent.provider}`);
  }
}

module.exports = { resolveProvider, VALID_PROVIDERS };
