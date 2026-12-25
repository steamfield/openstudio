/** Decodes a link's payload to the text of its spec, under the size limit an import has. */

import { MAX_IMPORT_BYTES } from '../import/limits';
import { ChartLinkError } from './errors';

/** The most bytes of spec text a link may decode to. */
export const MAX_LINK_BYTES = MAX_IMPORT_BYTES;

const STANDARD_BASE64 = /^[A-Za-z0-9+/]+$/;
/** The escapes of one UTF-8 character, by the length its first byte gives. */
const ESCAPED_CHARACTER =
  /%[0-7][0-9A-F]|%[CD][0-9A-F]%[89AB][0-9A-F]|%E[0-9A-F](?:%[89AB][0-9A-F]){2}|%F[0-7](?:%[89AB][0-9A-F]){3}/gi;
/** An escaped opening brace, after any byte-order mark and form-encoded whitespace. */
const ESCAPED_OBJECT = /^(?:%EF%BB%BF)?(?:%09|%0A|%0D|%20|\+)*%7B/i;

/** The refusal for a `spec` value that was cut or altered. `reason` says which step failed. */
function damaged(reason: 'base64' | 'deflate' | 'utf8', cause?: unknown): ChartLinkError {
  return new ChartLinkError(
    reason,
    'This link is damaged or incomplete, often because an app cut it short. Copy the whole link and open it again.',
    cause === undefined ? undefined : { cause },
  );
}

function tooLarge(): ChartLinkError {
  return new ChartLinkError(
    'too-large',
    "This link's chart is larger than 5 MB, the most Studio opens from a link.",
  );
}

/**
 * The bytes of base64url or standard base64, with or without `=` padding.
 * @throws {ChartLinkError} `base64` for anything outside those alphabets, or a length no encoder
 *   produces.
 */
function bytesFromBase64(payload: string): Uint8Array<ArrayBuffer> {
  const standard = payload
    .replaceAll('-', '+')
    .replaceAll('_', '/')
    .replace(/={1,2}$/, '');
  if (!STANDARD_BASE64.test(standard)) throw damaged('base64');
  try {
    return Uint8Array.from(atob(standard), (char) => char.charCodeAt(0));
  } catch (cause) {
    throw damaged('base64', cause);
  }
}

/** @throws {ChartLinkError} `deflate` when the stream refuses the bytes or they end early. */
async function nextChunk(
  reader: ReadableStreamDefaultReader<Uint8Array>,
): Promise<ReadableStreamReadResult<Uint8Array>> {
  try {
    return await reader.read();
  } catch (cause) {
    throw damaged('deflate', cause);
  }
}

/**
 * Inflates raw deflate, counting bytes as they arrive and cancelling the stream once they pass
 * {@link MAX_LINK_BYTES}.
 * @throws {ChartLinkError} `deflate` or `too-large`.
 */
async function inflateWithinLimit(compressed: Uint8Array<ArrayBuffer>): Promise<Blob> {
  const reader = new Blob([compressed])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await nextChunk(reader);
    if (done) return new Blob(chunks);
    size += value.byteLength;
    if (size > MAX_LINK_BYTES) {
      // Cancelling fails when bytes further on are also damaged. The size already decides.
      await reader.cancel().catch(() => undefined);
      throw tooLarge();
    }
    chunks.push(value as Uint8Array<ArrayBuffer>);
  }
}

/** @throws {ChartLinkError} `utf8` for bytes that are not UTF-8. */
function textFromUtf8(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (cause) {
    throw damaged('utf8', cause);
  }
}

/**
 * Decodes a `spec` value: base64url or standard base64, raw deflate, UTF-8. Stops inflating at
 * {@link MAX_LINK_BYTES}, so a small link cannot fill memory. A leading byte-order mark is dropped.
 * @throws {ChartLinkError} `base64`, `deflate`, `utf8` or `too-large`.
 */
export async function decodeSpecPayload(payload: string): Promise<string> {
  const inflated = await inflateWithinLimit(bytesFromBase64(payload));
  return textFromUtf8(await inflated.arrayBuffer());
}

/** One escaped character, kept as written when it is not UTF-8 after all, such as a surrogate. */
function decodeCharacter(escaped: string): string {
  try {
    return decodeURIComponent(escaped);
  } catch {
    return escaped;
  }
}

/**
 * Decodes a `json` value. A link written by hand can hold a bare `%` (as in "100%"), so when the
 * whole value is not valid percent-encoding, each escaped character is decoded and the rest is kept.
 * @throws {ChartLinkError} `too-large` past {@link MAX_LINK_BYTES}.
 */
export function decodeJsonPayload(payload: string): string {
  // Form encoders (URLSearchParams, Python's urlencode) escape the opening brace and write a
  // space as `+`. In any other link a `+` is a plus.
  const encoded = ESCAPED_OBJECT.test(payload) ? payload.replaceAll('+', ' ') : payload;
  let text: string;
  try {
    text = decodeURIComponent(encoded);
  } catch {
    text = encoded.replace(ESCAPED_CHARACTER, decodeCharacter);
  }
  if (new Blob([text]).size > MAX_LINK_BYTES) throw tooLarge();
  return text;
}
