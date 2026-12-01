/** Redacts downloads without changing the native history sent to providers. */

/** One HTTP exchange, excluding credential headers at capture time. */
export interface Recording {
  url: string;
  status: number;
  request: unknown;
  headers: Record<string, string>;
  events: { frame: string; payload?: unknown }[];
}

/** Removes the current key from visible text, including encoded representations. */
export function redactText(text: string, key: string): string {
  if (!key) return text;
  let clean = text;
  for (const secret of [JSON.stringify(key).slice(1, -1), encodeURIComponent(key), key]) {
    clean = clean.replaceAll(secret, '[redacted-key]');
  }
  return clean.replace(/([?&](?:key|api_key)=)[^&"\s\\]*/gi, '$1[redacted-key]');
}

function collectIdentifiers(entry: unknown, identifiers: Set<string>): void {
  if (typeof entry === 'string') {
    // HTTP error bodies can be JSON even when no SSE payload was parsed.
    for (const match of entry.matchAll(/"(?:id|\w+Id|\w+_id)"\s*:\s*"([^"\\]+)"/g)) {
      identifiers.add(match[1]);
    }
    return;
  }
  if (Array.isArray(entry)) {
    for (const child of entry) collectIdentifiers(child, identifiers);
    return;
  }
  if (typeof entry !== 'object' || entry === null) return;
  for (const [name, child] of Object.entries(entry)) {
    if (/(^id$|Id$|_id$)/.test(name) && typeof child === 'string' && child) identifiers.add(child);
    collectIdentifiers(child, identifiers);
  }
}

function identifierReplacements(identifiers: Set<string>): Map<string, string> {
  return new Map([...identifiers].map((id, index) => [id, `redacted-id-${index + 1}`]));
}

function replaceFrameIds(frame: string, replacements: Map<string, string>): string {
  const tokens = new Map(
    [...replacements].map(([id, replacement]) => [JSON.stringify(id), JSON.stringify(replacement)]),
  );
  const alternatives = [...tokens.keys()].map((token) =>
    token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  );
  if (!alternatives.length) return frame;
  // Match complete JSON values, never a substring inside a signature or a number.
  return frame.replace(
    new RegExp(`(:\\s*)(${alternatives.join('|')})`, 'g'),
    (_match, prefix: string, token: string) => prefix + tokens.get(token),
  );
}

/** Serializes a recording with credentials removed and ids replaced consistently.
 * @throws {TypeError} When the supplied value cannot be serialized as JSON.
 */
export function redact(value: unknown, key: string): string {
  const identifiers = new Set<string>();
  collectIdentifiers(value, identifiers);
  const replacements = identifierReplacements(identifiers);
  const serialized = JSON.stringify(
    value,
    (name, entry: unknown) => {
      if (/^(authorization|x-api-key|x-goog-api-key|apiKey|api_key|key)$/i.test(name))
        return undefined;
      if (typeof entry !== 'string') return entry;
      const clean =
        name === 'frame'
          ? replaceFrameIds(entry, replacements)
          : (replacements.get(entry) ?? entry);
      return redactText(clean, key);
    },
    2,
  );
  if (serialized === undefined) throw new TypeError('The recording is not JSON serializable.');
  return serialized;
}
