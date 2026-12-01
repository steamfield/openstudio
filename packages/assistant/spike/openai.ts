/** Runs OpenAI Chat Completions, OpenRouter and custom endpoints with native deltas. */

import type { ChatCompletionCreateParamsStreaming } from 'openai/resources/chat/completions';
import type { Observer, Settings } from './conversation';
import { object, PROMPT, setTitle, TITLE_SCHEMA } from './conversation';
import { collectSDK, reportSDK, turnDisplay } from './evidence';
import type { Recording } from './recording';
import { createTransport, fetchTurn } from './transport';

function mergeDelta(target: Record<string, unknown>, delta: Record<string, unknown>) {
  for (const [name, value] of Object.entries(delta)) {
    if (name === 'index' || value === null || value === undefined) continue;
    if (['id', 'type', 'format'].includes(name)) {
      target[name] = value;
      continue;
    }
    if (typeof value === 'string') {
      target[name] = typeof target[name] === 'string' ? target[name] + value : value;
    } else if (Array.isArray(value)) {
      const entries = Array.isArray(target[name]) ? target[name] : [];
      for (const [position, item] of value.entries()) {
        const fragment = object(item);
        const index = typeof fragment.index === 'number' ? fragment.index : position;
        const existing = object(entries[index]);
        // Type and format label a reasoning block; they are not streamed text fragments.
        const { type, format, ...fields } = fragment;
        mergeDelta(existing, fields);
        if (type != null) existing.type = type;
        if (format != null) existing.format = format;
        if (fragment.index != null) existing.index = fragment.index;
        entries[index] = existing;
      }
      target[name] = entries;
    } else if (value !== null && typeof value === 'object') {
      const nested = object(target[name]);
      mergeDelta(nested, object(value));
      target[name] = nested;
    } else target[name] = value;
  }
}

function readAssistant(payloads: Record<string, unknown>[], observer: Observer) {
  const assistant: Record<string, unknown> = { role: 'assistant', content: null };
  let stopped = false;
  for (const payload of payloads) {
    if (!Array.isArray(payload.choices)) continue;
    const choice = object(payload.choices[0]);
    const delta = object(choice.delta);
    const { role: _role, ...fields } = delta;
    mergeDelta(assistant, fields);
    if (choice.finish_reason) {
      stopped = true;
      observer.event(`Stop reason: ${choice.finish_reason}`);
    }
  }
  if (!stopped) throw new Error('The stream ended without a finish_reason.');
  return assistant;
}

function toolResults(assistant: Record<string, unknown>, observer: Observer) {
  if (!Array.isArray(assistant.tool_calls) || assistant.tool_calls.length !== 1) {
    throw new Error('Expected exactly one set_title call; inspect the first response.');
  }
  return assistant.tool_calls.map((value) => {
    const call = object(value);
    const fn = object(call.function);
    if (typeof call.id !== 'string' || typeof fn.arguments !== 'string') {
      throw new Error('The tool call is missing its id or JSON arguments.');
    }
    delete call.index;
    return {
      role: 'tool',
      tool_call_id: call.id,
      content: setTitle(fn.name, JSON.parse(fn.arguments), observer),
    };
  });
}

async function sdkTurn(
  settings: Settings,
  baseURL: string,
  body: object,
  fetch: typeof globalThis.fetch,
  display: (payload: Record<string, unknown>) => void,
  sdk: Record<string, unknown>[],
) {
  const { default: OpenAI } = await import('openai');
  const client = new OpenAI({
    apiKey: settings.key,
    baseURL,
    maxRetries: 0,
    dangerouslyAllowBrowser: true,
    fetch,
  });
  // The SDK accepts extension fields at runtime; keep OpenRouter's native body intact.
  await collectSDK(
    await client.chat.completions.create(body as ChatCompletionCreateParamsStreaming),
    display,
    sdk,
  );
}

async function requestTurn(
  settings: Settings,
  baseURL: string,
  body: object,
  observer: Observer,
  recordings: Recording[],
) {
  const display = turnDisplay(observer);
  const transport = createTransport(
    settings.key,
    observer,
    recordings,
    settings.mode === 'fetch' ? display : () => {},
  );
  const sdk: Record<string, unknown>[] = [];
  try {
    if (settings.mode === 'fetch') {
      await fetchTurn(
        transport,
        `${baseURL}/chat/completions`,
        { Authorization: `Bearer ${settings.key}` },
        body,
      );
    } else {
      await sdkTurn(settings, baseURL, body, transport.fetch, display, sdk);
    }
  } finally {
    try {
      await transport.finish();
    } finally {
      if (settings.mode === 'sdk')
        reportSDK(transport.payloads, sdk, observer, transport.recording);
    }
  }
  return readAssistant(settings.mode === 'sdk' ? sdk : transport.payloads, observer);
}

/** Streams a tool call and its answer through the selected Chat Completions endpoint.
 * @throws {Error} When the provider fails or does not complete the expected tool conversation.
 */
export async function runOpenAI(settings: Settings, observer: Observer, recordings: Recording[]) {
  const baseURL =
    settings.provider === 'openrouter'
      ? 'https://openrouter.ai/api/v1'
      : settings.provider === 'openai'
        ? 'https://api.openai.com/v1'
        : settings.baseURL.replace(/\/$/, '');
  const messages: Record<string, unknown>[] = [{ role: 'user', content: PROMPT }];
  const body = {
    model: settings.model,
    messages,
    stream: true,
    stream_options: { include_usage: true },
    tools: [
      {
        type: 'function',
        function: {
          name: 'set_title',
          description: 'Set the chart title.',
          parameters: TITLE_SCHEMA,
        },
      },
    ],
    ...(settings.thinking
      ? settings.provider === 'openrouter'
        ? { reasoning: { enabled: true } }
        : { reasoning_effort: 'medium' }
      : {}),
  };
  const assistant = await requestTurn(settings, baseURL, body, observer, recordings);
  const results = toolResults(assistant, observer);
  messages.push(assistant, ...results);
  const answer = await requestTurn(settings, baseURL, body, observer, recordings);
  if (answer.tool_calls)
    throw new Error('The second turn called another tool instead of answering.');
}
