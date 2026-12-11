const env = require('../config/env');
const anthropic = require('./anthropic');
const gemini = require('./gemini');
const deepseek = require('./openaiCompatible');
const openaiCompatible = require('./openaiCompatible');

// Resolve o adaptador + credenciais a partir do registro do agente no banco.
// `agent.provider` é um dos: 'anthropic' | 'gemini' | 'deepseek' | 'openai_compatible'.
function resolveProvider(agent) {
  switch (agent.provider) {
    case 'anthropic':
      return {
        adapter: anthropic,
        call: (args) => anthropic.step({ apiKey: env.providers.anthropic.apiKey, model: agent.model, ...args }),
      };
    case 'gemini':
      return {
        adapter: gemini,
        call: (args) => gemini.step({ apiKey: env.providers.gemini.apiKey, model: agent.model, ...args }),
      };
    case 'deepseek':
      return {
        adapter: deepseek,
        call: (args) =>
          deepseek.step({
            apiKey: env.providers.deepseek.apiKey,
            baseUrl: 'https://api.deepseek.com',
            model: agent.model,
            ...args,
          }),
      };
    case 'openai_compatible':
      return {
        adapter: openaiCompatible,
        call: (args) =>
          openaiCompatible.step({
            apiKey: env.providers.openai_compatible.apiKey,
            baseUrl: env.providers.openai_compatible.baseUrl,
            model: agent.model,
            ...args,
          }),
      };
    default:
      throw new Error(`Provedor desconhecido: ${agent.provider}`);
  }
}

module.exports = { resolveProvider };
