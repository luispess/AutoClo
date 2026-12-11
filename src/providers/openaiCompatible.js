// Adaptador para APIs compatíveis com OpenAI Chat Completions
// (Grok/xAI, DeepSeek, Cloudflare Workers AI, OpenRouter) — tool calling no formato OpenAI.
const { ProviderError } = require('./base');

function toOpenAiTools(tools) {
  if (!tools || !tools.length) return undefined;
  return tools.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.input_schema },
  }));
}

// O formato OpenAI usa mensagens "assistant" com tool_calls e mensagens "tool"
// separadas (uma por resultado) em vez de blocos dentro da mesma mensagem.
function toOpenAiMessages(systemPrompt, messages) {
  const out = [];
  if (systemPrompt) out.push({ role: 'system', content: systemPrompt });
  for (const m of messages) {
    if (m.role === 'assistant') {
      const textBlocks = m.content.filter((b) => b.type === 'text');
      const toolUses = m.content.filter((b) => b.type === 'tool_use');
      const text = textBlocks.map((b) => b.text).join('\n');
      out.push({
        role: 'assistant',
        content: text || (toolUses.length ? null : ''),
        tool_calls: toolUses.length
          ? toolUses.map((t) => ({
              id: t.id,
              type: 'function',
              function: { name: t.name, arguments: JSON.stringify(t.input) },
            }))
          : undefined,
      });
    } else {
      const toolResults = m.content.filter((b) => b.type === 'tool_result');
      const textBlocks = m.content.filter((b) => b.type === 'text');
      if (textBlocks.length) {
        out.push({ role: 'user', content: textBlocks.map((b) => b.text).join('\n') });
      }
      for (const tr of toolResults) {
        out.push({
          role: 'tool',
          tool_call_id: tr.tool_use_id,
          content: typeof tr.content === 'string' ? tr.content : JSON.stringify(tr.content),
        });
      }
    }
  }
  return out;
}

async function step({
  apiKey,
  baseUrl,
  model,
  systemPrompt,
  messages,
  tools,
  providerLabel = 'OpenAI-compatível',
  apiKeyEnvName = 'API key',
  baseUrlEnvName = 'base URL',
  extraHeaders = {},
}) {
  if (!apiKey) throw new ProviderError(`${apiKeyEnvName} não configurada para ${providerLabel}.`, 500);
  if (!baseUrl) throw new ProviderError(`${baseUrlEnvName} não configurada para ${providerLabel}.`, 500);

  const url = `${baseUrl.replace(/\/$/, '')}/chat/completions`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'content-type': 'application/json',
      ...extraHeaders,
    },
    body: JSON.stringify({
      model,
      messages: toOpenAiMessages(systemPrompt, messages),
      tools: toOpenAiTools(tools),
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new ProviderError(`${providerLabel}: ${res.status} ${text}`, res.status);
  }
  const data = await res.json();
  const choice = (data.choices || [])[0];
  const msg = (choice && choice.message) || {};

  const textParts = msg.content ? [msg.content] : [];
  const toolCalls = (msg.tool_calls || []).map((tc) => ({
    id: tc.id,
    name: tc.function.name,
    input: safeJsonParse(tc.function.arguments),
  }));

  const content = [];
  if (msg.content) content.push({ type: 'text', text: msg.content });
  for (const tc of toolCalls) content.push({ type: 'tool_use', id: tc.id, name: tc.name, input: tc.input });

  return {
    role: 'assistant',
    textParts,
    toolCalls,
    neutralAssistantMessage: { role: 'assistant', content },
    stopReason: choice && choice.finish_reason,
  };
}

function safeJsonParse(str) {
  try {
    return typeof str === 'string' ? JSON.parse(str) : str || {};
  } catch {
    return {};
  }
}

function toolResultsMessage(results) {
  return {
    role: 'user',
    content: results.map((r) => ({ type: 'tool_result', tool_use_id: r.tool_use_id, content: r.content, is_error: r.is_error })),
  };
}

module.exports = { step, toolResultsMessage };
