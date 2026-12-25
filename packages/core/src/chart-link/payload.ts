/** Decodes a link's payload to the text of its spec, under the size limit an import has. */

import { MAX_IMPORT_BYTES } from '../import/limits';
import { ChartLinkError } from './errors';

/** The most bytes of spec text a link may decode to. */
export const MAX_LINK_BYTES = MAX_IMPORT_BYTES;

const PERCENT_RUN = /(%[0-9A-Fa-f]{2})+/g;

function tooLarge(): ChartLinkError {
  return new ChartLinkError(
    'too-large',
    "This link's chart is larger than 5 MB, the most Studio opens from a link.",
  );
}

/**
 * Decodes a `spec` value: base64url or standard base64, raw deflate, UTF-8. Stops inflating at
 * {@link MAX_LINK_BYTES}, so a small link cannot fill memory.
 * @throws {ChartLinkError} `base64`, `deflate`, `utf8` or `too-large`.
 */
export async function decodeSpecPayload(_payload: string): Promise<string> {
  throw new Error('not implemented');
}

/** One run of `%XX` escapes, kept as written when it is not UTF-8 (`%FF` is more likely text). */
function decodePercentRun(run: string): string {
  try {
    return decodeURIComponent(run);
  } catch {
    return run;
  }
}

/**
 * Decodes a `json` value. A link written by hand can hold a bare `%` (as in "100%"), so when the
 * whole value is not valid percent-encoding, each valid run is decoded and the rest is kept.
 * @throws {ChartLinkError} `too-large` past {@link MAX_LINK_BYTES}.
 */
export function decodeJsonPayload(payload: string): string {
  // Form encoders (URLSearchParams, Python's urlencode) escape the opening brace and write a
  // space as `+`. In any other link a `+` is a plus.
  const encoded = /^%7B/i.test(payload) ? payload.replaceAll('+', ' ') : payload;
  let text: string;
  try {
    text = decodeURIComponent(encoded);
  } catch {
    text = encoded.replace(PERCENT_RUN, decodePercentRun);
  }
  if (new Blob([text]).size > MAX_LINK_BYTES) throw tooLarge();
  return text;
}
