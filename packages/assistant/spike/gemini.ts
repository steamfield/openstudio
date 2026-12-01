/** Preserves Gemini parts and thought signatures across a streamed function response. */

import type { Observer, Settings } from './conversation';
import { object, PROMPT, setTitle, TITLE_SCHEMA } from './conversation';
import type { Recording } from './recording';
import { createTransport, drain, fetchTurn } from './transport';

function readParts(payloads: Record<string, unknown>[], observer: Observer) {
  const parts: Record<string, unknown>[] = [];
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

async function requestTurn(
  settings: Settings,
  body: Record<string, unknown>,
  observer: Observer,
  recordings: Recording[],
) {
  const transport = createTransport(settings.key, observer, recordings);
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
      const { GoogleGenAI } = await import('@google/genai');
      const client = new GoogleGenAI({
        apiKey: settings.key,
        httpOptions: {
          apiVersion: 'v1beta',
          fetch: transport.fetch,
          retryOptions: { attempts: 1 },
        },
      });
      // extraBody retains native wire parts without translating thought signatures.
      await drain(
        await client.models.generateContentStream({
          model: settings.model,
          contents: PROMPT,
          config: { httpOptions: { extraBody: body } },
        }),
      );
    }
  } finally {
    await transport.finish();
  }
  return readParts(transport.payloads, observer);
}

/** Streams one function call and sends its signed native parts back with the result.
 * @throws {Error} When a provider, stream or toy tool fails.
 */
export async function runGemini(settings: Settings, observer: Observer, recordings: Recording[]) {
  const contents: Record<string, unknown>[] = [{ role: 'user', parts: [{ text: PROMPT }] }];
  const body = {
    contents,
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
    ...(settings.thinking
      ? { generationConfig: { thinkingConfig: { includeThoughts: true } } }
      : {}),
  };
  const parts = await requestTurn(settings, body, observer, recordings);
  const calls = parts.filter((part) => part.functionCall);
  if (calls.length !== 1)
    throw new Error('Expected exactly one set_title call; inspect the first response.');
  const call = object(calls[0].functionCall);
  const response = {
    functionResponse: {
      name: call.name,
      ...(call.id ? { id: call.id } : {}),
      response: { result: setTitle(call.name, call.args, observer) },
    },
  };
  contents.push({ role: 'model', parts }, { role: 'user', parts: [response] });
  const answer = await requestTurn(settings, body, observer, recordings);
  if (answer.some((part) => part.functionCall)) {
    throw new Error('The second turn called another tool instead of answering.');
  }
}
