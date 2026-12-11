// Adaptador para a API do Google Gemini — generateContent com function calling.
// Docs: https://ai.google.dev/gemini-api/docs/function-calling
const { ProviderError } = require('./base');

function endpoint(model, apiKey) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
}

// JSON Schema usado nas tools é compatível o suficiente com o "Schema" do Gemini
// para os casos deste projeto (object/string/enum/array simples).
function toGeminiTools(tools) {
  if (!tools || !tools.length) return undefined;
  return [
    {
      functionDeclarations: tools.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: t.input_schema,
      })),
    },
  ];
}

function toGeminiContents(messages) {
  return messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: m.content.map((block) => {
      if (block.type === 'text') return { text: block.text };
      if (block.type === 'tool_use') return { functionCall: { name: block.name, args: block.input } };
      if (block.type === 'tool_result') {
        return {
          functionResponse: {
            name: block.name,
            response: { content: typeof block.content === 'string' ? block.content : JSON.stringify(block.content) },
          },
        };
      }
      return { text: '' };
    }),
  }));
}

async function step({ apiKey, model, systemPrompt, messages, tools }) {
  if (!apiKey) throw new ProviderError('GEMINI_API_KEY não configurada.', 500);

  const res = await fetch(endpoint(model, apiKey), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
      contents: toGeminiContents(messages),
      tools: toGeminiTools(tools),
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new ProviderError(`Gemini API: ${res.status} ${text}`, res.status);
  }
  const data = await res.json();
  const candidate = (data.candidates || [])[0];
  const parts = (candidate && candidate.content && candidate.content.parts) || [];

  const textParts = [];
  const toolCalls = [];
  const content = [];
  let callIndex = 0;
  for (const part of parts) {
    if (part.text) {
      textParts.push(part.text);
      content.push({ type: 'text', text: part.text });
    } else if (part.functionCall) {
      // Gemini não manda um "id" de chamada — geramos um local, estável dentro deste passo.
      const id = `gemini-call-${callIndex++}`;
      toolCalls.push({ id, name: part.functionCall.name, input: part.functionCall.args || {} });
      content.push({ type: 'tool_use', id, name: part.functionCall.name, input: part.functionCall.args || {} });
    }
  }

  return {
    role: 'assistant',
    textParts,
    toolCalls,
    neutralAssistantMessage: { role: 'assistant', content },
    stopReason: candidate && candidate.finishReason,
  };
}

function toolResultsMessage(results) {
  return {
    role: 'user',
    content: results.map((r) => ({
      type: 'tool_result',
      tool_use_id: r.tool_use_id,
      name: r.name,
      content: r.content,
      is_error: r.is_error,
    })),
  };
}

module.exports = { step, toolResultsMessage };
