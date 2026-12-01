/** Reassembles Anthropic content blocks, including thinking and signatures, verbatim. */

import type { MessageCreateParamsStreaming } from '@anthropic-ai/sdk/resources/messages';
import type { Observer, Settings } from './conversation';
import { object, PROMPT, setTitle, TITLE_SCHEMA } from './conversation';
import { collectSDK, reportSDK, turnDisplay } from './evidence';
import type { Recording } from './recording';
import { createTransport, fetchTurn } from './transport';

function readContent(payloads: Record<string, unknown>[], observer: Observer) {
  const content: Record<string, unknown>[] = [];
  const argumentsByIndex = new Map<number, string>();
  let stopped = false;
  for (const payload of payloads) {
    const index = typeof payload.index === 'number' ? payload.index : -1;
    if (payload.type === 'content_block_start')
      content[index] = { ...object(payload.content_block) };
    if (payload.type === 'content_block_delta') {
      const block = content[index];
      if (!block) throw new Error('A content delta arrived before its block.');
      const delta = object(payload.delta);
      if (delta.type === 'input_json_delta') {
        argumentsByIndex.set(
          index,
          (argumentsByIndex.get(index) ?? '') + String(delta.partial_json ?? ''),
        );
      } else {
        const field =
          delta.type === 'text_delta'
            ? 'text'
            : delta.type === 'thinking_delta'
              ? 'thinking'
              : delta.type === 'signature_delta'
                ? 'signature'
                : '';
        if (!field) throw new Error(`Unsupported Anthropic delta: ${delta.type}`);
        block[field] = String(block[field] ?? '') + String(delta[field] ?? '');
      }
    }
    const stopReason = object(payload.delta).stop_reason;
    if (stopReason) observer.event(`Stop reason: ${stopReason}`);
    if (payload.type === 'message_stop') stopped = true;
  }
  if (!stopped) throw new Error('The stream ended without message_stop.');
  for (const [index, json] of argumentsByIndex) content[index].input = JSON.parse(json);
  return content;
}

async function sdkTurn(
  settings: Settings,
  body: object,
  fetch: typeof globalThis.fetch,
  display: (payload: Record<string, unknown>) => void,
  sdk: Record<string, unknown>[],
) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic({
    apiKey: settings.key,
    defaultHeaders: { 'anthropic-version': '2023-06-01' },
    maxRetries: 0,
    dangerouslyAllowBrowser: true,
    fetch,
  });
  await collectSDK(
    await client.messages.create(body as MessageCreateParamsStreaming),
    display,
    sdk,
  );
}

async function requestTurn(
  settings: Settings,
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
        'https://api.anthropic.com/v1/messages',
        {
          'x-api-key': settings.key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body,
      );
    } else {
      await sdkTurn(settings, body, transport.fetch, display, sdk);
    }
  } finally {
    try {
      await transport.finish();
    } finally {
      if (settings.mode === 'sdk')
        reportSDK(transport.payloads, sdk, observer, transport.recording);
    }
  }
  return readContent(settings.mode === 'sdk' ? sdk : transport.payloads, observer);
}

/** Streams a Messages tool call and replays every native content block on turn two.
 * @throws {Error} When a provider, stream or toy tool fails.
 */
export async function runAnthropic(
  settings: Settings,
  observer: Observer,
  recordings: Recording[],
) {
  const messages: Record<string, unknown>[] = [{ role: 'user', content: PROMPT }];
  const body = {
    model: settings.model,
    max_tokens: 4096,
    stream: true,
    messages,
    tools: [{ name: 'set_title', description: 'Set the chart title.', input_schema: TITLE_SCHEMA }],
    ...(settings.thinking ? { thinking: { type: 'enabled', budget_tokens: 1024 } } : {}),
  };
  const content = await requestTurn(settings, body, observer, recordings);
  const calls = content.filter((block) => block.type === 'tool_use');
  if (calls.length !== 1 || typeof calls[0].id !== 'string') {
    throw new Error('Expected exactly one set_title call with an id; inspect the first response.');
  }
  const call = calls[0];
  const result = {
    type: 'tool_result',
    tool_use_id: call.id,
    content: setTitle(call.name, call.input, observer),
  };
  messages.push({ role: 'assistant', content }, { role: 'user', content: [result] });
  const answer = await requestTurn(settings, body, observer, recordings);
  if (answer.some((block) => block.type === 'tool_use')) {
    throw new Error('The second turn called another tool instead of answering.');
  }
}
