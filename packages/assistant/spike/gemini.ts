/** Preserves Gemini parts and thought signatures across a streamed function response. */

import type { Content, GenerateContentConfig, Part } from '@google/genai';
import type { Observer, Settings } from './conversation';
import { object, PROMPT, setTitle, TITLE_SCHEMA } from './conversation';
import { collectSDK, reportSDK, turnDisplay } from './evidence';
import type { Recording } from './recording';
import { createTransport, fetchTurn } from './transport';

function readParts(payloads: Record<string, unknown>[], observer: Observer) {
  const parts: Part[] = [];
  let stopped = false;
  for (const payload of payloads) {
    if (!Array.isArray(payload.candidates)) {
      if (payload.promptFeedback)
        observer.event(`Prompt feedback: ${JSON.stringify(payload.promptFeedback)}`);
      continue;
    }
    const candidate = object(payload.candidates[0]);
    const content = object(candidate.content);
    if (Array.isArray(content.parts)) parts.push(...content.parts.map(object));
    if (candidate.finishReason) {
      stopped = true;
      observer.event(`Stop reason: ${candidate.finishReason}`);
    }
  }
  if (!stopped)
    throw new Error('The stream ended without a finishReason; inspect prompt feedback.');
  return parts;
}

async function sdkTurn(
  settings: Settings,
  contents: Content[],
  config: GenerateContentConfig,
  fetch: typeof globalThis.fetch,
  display: (payload: Record<string, unknown>) => void,
  sdk: Record<string, unknown>[],
) {
  const { GoogleGenAI } = await import('@google/genai');
  const client = new GoogleGenAI({
    apiKey: settings.key,
    httpOptions: {
      apiVersion: 'v1beta',
      fetch,
      retryOptions: { attempts: 1 },
    },
  });
  await collectSDK(
    await client.models.generateContentStream({
      model: settings.model,
      contents,
      config,
    }),
    display,
    sdk,
  );
}

async function requestTurn(
  settings: Settings,
  contents: Content[],
  config: GenerateContentConfig,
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
  const body = {
    contents,
    tools: config.tools,
    ...(config.thinkingConfig
      ? { generationConfig: { thinkingConfig: config.thinkingConfig } }
      : {}),
  };
  try {
    if (settings.mode === 'fetch') {
      const model = encodeURIComponent(settings.model.replace(/^models\//, ''));
      await fetchTurn(
        transport,
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`,
        { 'x-goog-api-key': settings.key },
        body,
      );
    } else {
      await sdkTurn(settings, contents, config, transport.fetch, display, sdk);
    }
  } finally {
    try {
      await transport.finish();
    } finally {
      if (settings.mode === 'sdk')
        reportSDK(transport.payloads, sdk, observer, transport.recording);
    }
  }
  return readParts(settings.mode === 'sdk' ? sdk : transport.payloads, observer);
}

/** Streams one function call and sends its signed native parts back with the result.
 * @throws {Error} When a provider, stream or toy tool fails.
 */
export async function runGemini(settings: Settings, observer: Observer, recordings: Recording[]) {
  const contents: Content[] = [{ role: 'user', parts: [{ text: PROMPT }] }];
  const config: GenerateContentConfig = {
    tools: [
      {
        functionDeclarations: [
          {
            name: 'set_title',
            description: 'Set the chart title.',
            parametersJsonSchema: TITLE_SCHEMA,
          },
        ],
      },
    ],
    ...(settings.thinking ? { thinkingConfig: { includeThoughts: true } } : {}),
  };
  const parts = await requestTurn(settings, contents, config, observer, recordings);
  const calls = parts.filter((part) => part.functionCall);
  if (calls.length !== 1)
    throw new Error('Expected exactly one set_title call; inspect the first response.');
  const call = calls[0].functionCall;
  if (!call?.name) throw new Error('The function call is missing its name.');
  const response = {
    functionResponse: {
      name: call.name,
      ...(call.id ? { id: call.id } : {}),
      response: { result: setTitle(call.name, call.args, observer) },
    },
  };
  contents.push({ role: 'model', parts }, { role: 'user', parts: [response] });
  const answer = await requestTurn(settings, contents, config, observer, recordings);
  if (answer.some((part) => part.functionCall)) {
    throw new Error('The second turn called another tool instead of answering.');
  }
}
