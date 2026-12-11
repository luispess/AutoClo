// Interface comum que todo provedor implementa:
//   step({ systemPrompt, messages, tools }) -> {
//     role: 'assistant',
//     textParts: string[],           // texto que o modelo "disse"
//     toolCalls: [{ id, name, input }],
//     rawAssistantMessage,           // mensagem no formato nativo do provedor (pra reusar no histórico)
//     stopReason,                    // 'tool_use' | 'end_turn' | outro
//   }
//
// `messages` fica sempre no formato NEUTRO abaixo (independente de provedor):
//   { role: 'user'|'assistant', content: [{ type:'text', text } | { type:'tool_use', id, name, input } | { type:'tool_result', tool_use_id, content, is_error }] }
// Cada adaptador converte de/para o formato neutro.

class ProviderError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ProviderError';
    this.status = status || 502;
    this.publicMessage = message;
  }
}

module.exports = { ProviderError };
