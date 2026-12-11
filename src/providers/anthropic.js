// Adaptador para a API da Anthropic (Claude) — Messages API com tool use.
// Docs: https://docs.claude.com/en/api/messages
const { ProviderError } = require('./base');

const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';

function toAnthropicMessages(messages) {
  return messages.map((m) => ({
    role: m.role,
    content: m.content.map((block) => {
      if (block.type === 'text') return { type: 'text', text: block.text };
      if (block.type === 'tool_use') return { type: 'tool_use', id: block.id, name: block.name, input: block.input };
      if (block.type === 'tool_result') {
        return {
          type: 'tool_result',
          tool_use_id: block.tool_use_id,
          content: typeof block.content === 'string' ? block.content : JSON.stringify(block.content),
          is_error: !!block.is_error,
        };
      }
      return block;
    }),
  }));
}

async function step({ apiKey, model, systemPrompt, messages, tools, maxTokens = 4096 }) {
  if (!apiKey) throw new ProviderError('ANTHROPIC_API_KEY não configurada.', 500);

  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': API_VERSION,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      system: systemPrompt || undefined,
      messages: toAnthropicMessages(messages),
      tools: tools && tools.length ? tools : undefined,
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new ProviderError(`Anthropic API: ${res.status} ${text}`, res.status);
  }
  const data = await res.json();

  const textParts = [];
  const toolCalls = [];
  const content = [];
  for (const block of data.content || []) {
    if (block.type === 'text') {
      textParts.push(block.text);
      content.push({ type: 'text', text: block.text });
    } else if (block.type === 'tool_use') {
      toolCalls.push({ id: block.id, name: block.name, input: block.input });
      content.push({ type: 'tool_use', id: block.id, name: block.name, input: block.input });
    }
  }

  return {
    role: 'assistant',
    textParts,
    toolCalls,
    neutralAssistantMessage: { role: 'assistant', content },
    stopReason: data.stop_reason,
  };
}

// Monta a mensagem neutra "user" com os resultados de tool_use, para o próximo passo.
function toolResultsMessage(results) {
  return {
    role: 'user',
    content: results.map((r) => ({
      type: 'tool_result',
      tool_use_id: r.tool_use_id,
      content: r.content,
      is_error: r.is_error,
    })),
  };
}

module.exports = { step, toolResultsMessage };
