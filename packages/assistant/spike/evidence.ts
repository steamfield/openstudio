/** Assembles visible turns and compares SDK yields with captured wire fields. */
import type { Observer } from './conversation';
import { object } from './conversation';
import type { Recording } from './recording';

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function fragments(payload: Record<string, unknown>): [string, string] {
  if (Array.isArray(payload.choices)) {
    const delta = object(object(payload.choices[0]).delta);
    const details = Array.isArray(delta.reasoning_details) ? delta.reasoning_details : [];
    return [
      text(delta.content),
      text(delta.reasoning ?? delta.reasoning_content) ||
        details.map((detail) => text(object(detail).text ?? object(detail).summary)).join(''),
    ];
  }
  if (Array.isArray(payload.candidates)) {
    const parts = object(object(payload.candidates[0]).content).parts;
    const native = Array.isArray(parts) ? parts.map(object) : [];
    return [
      native
        .filter((part) => !part.thought)
        .map((part) => text(part.text))
        .join(''),
      native
        .filter((part) => part.thought)
        .map((part) => text(part.text))
        .join(''),
    ];
  }
  const block = object(payload.content_block ?? payload.delta);
  return [text(block.text), text(block.thinking)];
}

/** Returns a stream consumer that updates the current turn's complete visible text. */
export function turnDisplay(observer: Observer) {
  let answer = '';
  let thinking = '';
  return (payload: Record<string, unknown>) => {
    const [answerDelta, thinkingDelta] = fragments(payload);
    answer += answerDelta;
    thinking += thinkingDelta;
    observer.output(answer, thinking);
  };
}

/** Collects actual SDK yields for native history and updates the visible turn.
 * @throws {Error} When the SDK's stream fails.
 */
export async function collectSDK<T>(
  stream: AsyncIterable<T>,
  display: (payload: Record<string, unknown>) => void,
  payloads: Record<string, unknown>[],
) {
  for await (const chunk of stream) {
    const payload = object(chunk);
    payloads.push(payload);
    display(payload);
  }
  return payloads;
}

function leaves(value: unknown, path = '$'): { path: string; value: unknown }[] {
  if (value === undefined) return [];
  if (value === null || typeof value !== 'object') return [{ path, value }];
  const entries = Object.entries(value);
  return entries.length
    ? entries.flatMap(([name, child]) => leaves(child, `${path}.${name}`))
    : [{ path, value }];
}

/** Records fields absent from SDK yields without repairing its native history. */
export function reportSDK(
  wire: Record<string, unknown>[],
  sdk: Record<string, unknown>[],
  observer: Observer,
  recording: Recording | undefined,
) {
  const available = new Map<string, number>();
  for (const leaf of sdk.flatMap((payload) => leaves(payload))) {
    const token = JSON.stringify(leaf);
    available.set(token, (available.get(token) ?? 0) + 1);
  }
  const missing = wire
    .flatMap((payload) => leaves(payload))
    .filter((leaf) => {
      const token = JSON.stringify(leaf);
      const remaining = available.get(token) ?? 0;
      if (!remaining) return true;
      available.set(token, remaining - 1);
      return false;
    });
  observer.sdk(
    `SDK yields:\n${JSON.stringify(sdk, null, 2)}\nWire fields absent or changed in SDK yields:\n${JSON.stringify(missing, null, 2)}`,
  );
  if (recording) {
    recording.sdkPayloads = sdk;
    recording.sdkMissing = missing;
  }
}
