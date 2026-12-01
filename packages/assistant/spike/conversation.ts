/** Defines the manual spike's inputs and the two-turn provider dispatch. */
import type { Recording } from './recording';

/** Provider settings held only for the current browser run. */
export interface Settings {
  provider: string;
  mode: string;
  key: string;
  model: string;
  baseURL: string;
  thinking: boolean;
}

/** Receives wire events, requests and the toy tool's visible result. */
export interface Observer {
  event(text: string): void;
  request(body: string): void;
  title(title: string): void;
  output(text: string, thinking: string): void;
  sdk(text: string): void;
}

/** The fixed prompt requests one tool call followed by a plain answer. */
export const PROMPT =
  'Call set_title exactly once with title "Provider spike". After receiving the tool result, confirm the title in one sentence. Do not call another tool.';

/** The only tool schema sent by the spike. */
export const TITLE_SCHEMA = {
  type: 'object',
  properties: { title: { type: 'string' } },
  required: ['title'],
  additionalProperties: false,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Reads a provider JSON object without trusting its shape. */
export function object(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

/** Accepts only the toy tool and reports the title before returning its result.
 * @throws {Error} When the provider returns an unknown tool or malformed arguments.
 */
export function setTitle(name: unknown, input: unknown, observer: Observer): string {
  const title = object(input).title;
  if (name !== 'set_title' || typeof title !== 'string') {
    throw new Error('Expected set_title with a string title; inspect the first response.');
  }
  observer.title(title);
  return 'Title set';
}

/** Runs exactly two requests using the selected provider's native history.
 * @throws {Error} When the provider, stream or tool call fails.
 */
export async function runConversation(
  settings: Settings,
  observer: Observer,
  recordings: Recording[],
) {
  if (settings.provider === 'anthropic') {
    const { runAnthropic } = await import('./anthropic');
    return runAnthropic(settings, observer, recordings);
  }
  if (settings.provider === 'gemini') {
    const { runGemini } = await import('./gemini');
    return runGemini(settings, observer, recordings);
  }
  const { runOpenAI } = await import('./openai');
  return runOpenAI(settings, observer, recordings);
}
