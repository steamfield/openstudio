/** Redacts downloads without changing the native history sent to providers. */

/** One HTTP exchange, excluding credential headers at capture time. */
export interface Recording {
  url: string;
  status: number;
  request: unknown;
  headers: Record<string, string>;
  events: { frame: string; payload?: unknown }[];
  sdkPayloads?: unknown[];
  sdkMissing?: { path: string; value: unknown }[];
}

/** Identifies the run that produced a recording, without credentials. */
export interface RecordingMetadata {
  provider: string;
  transport: string;
  model: string;
  date: string;
  origin: string;
}

/** Builds a portable filename from every run metadata field. */
export function recordingFilename(metadata: RecordingMetadata, key: string): string {
  const parts = [
    metadata.provider,
    metadata.transport,
    metadata.model,
    metadata.date,
    metadata.origin,
  ];
  const filename = parts
    .map((part) =>
      redactText(part, key)
        .replace(/[^A-Za-z0-9.-]+/g, '-')
        .slice(0, 45),
    )
    .join('_');
  return `${filename}.json`;
}

/** Identifies credential-bearing HTTP headers regardless of capitalization. */
export function credentialHeader(name: string): boolean {
  return /^(authorization|x-api-key|x-goog-api-key)$/i.test(name);
}

/** Removes the current key from visible text, including encoded representations. */
export function redactText(text: string, key: string): string {
  let clean = text;
  for (const secret of key
    ? [JSON.stringify(key).slice(1, -1), encodeURIComponent(key), key]
    : []) {
    clean = clean.replaceAll(secret, '[redacted-key]');
  }
  clean = clean.replace(
    /\b(?:sk-(?:ant-|or-)[A-Za-z0-9_*.…-]+|sk-[A-Za-z0-9_*.…-]{8,}|AIza[0-9A-Za-z_*.…-]{20,})/g,
    '[redacted-key]',
  );
  return clean.replace(/([?&](?:key|api_key)=)[^&"\s\\]*/gi, '$1[redacted-key]');
}

function collectIdentifiers(entry: unknown, identifiers: Set<string>): void {
  if (typeof entry === 'string') {
    for (const match of entry.matchAll(/org-[A-Za-z0-9]+|projects\/\d+/g))
      identifiers.add(match[0]);
    for (const match of entry.matchAll(/"consumer"\s*:\s*(\d+)/g)) identifiers.add(match[1]);
    // HTTP error bodies can be JSON even when no SSE payload was parsed.
    for (const match of entry.matchAll(/"(?:id|\w+Id|\w+_id|consumer)"\s*:\s*"([^"\\]+)"/g)) {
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
    if (name === 'consumer' && typeof child === 'number') identifiers.add(String(child));
    if (/(^id$|Id$|_id$|^consumer$)/.test(name) && typeof child === 'string' && child)
      identifiers.add(child);
    collectIdentifiers(child, identifiers);
  }
}

function identifierReplacements(identifiers: Set<string>): Map<string, string> {
  return new Map([...identifiers].map((id, index) => [id, `redacted-id-${index + 1}`]));
}

function replaceFrameIds(frame: string, replacements: Map<string, string>): string {
  // Match valid JSON string values, including escaped slashes and Unicode ids.
  const values = /(:\s*)("(?:[^"\\\p{Cc}]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*")/gu;
  const clean = frame.replace(values, (match, prefix: string, token: string) => {
    const decoded: unknown = JSON.parse(token);
    if (typeof decoded !== 'string') return match;
    const replacement =
      replacements.get(decoded) ??
      decoded.replace(
        /org-[A-Za-z0-9]+|projects\/\d+/g,
        (account) => replacements.get(account) ?? '[redacted-account]',
      );
    return replacement === decoded ? match : prefix + JSON.stringify(replacement);
  });
  return clean.replace(/("consumer"\s*:\s*)(\d+)/g, (match, prefix: string, consumer: string) =>
    replacements.has(consumer) ? prefix + JSON.stringify(replacements.get(consumer)) : match,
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
      if (name === 'consumer' && typeof entry === 'number') return replacements.get(String(entry));
      if (typeof entry !== 'string') return entry;
      const clean =
        name === 'frame'
          ? replaceFrameIds(entry, replacements)
          : (replacements.get(entry) ?? entry);
      return redactText(
        clean.replace(
          /org-[A-Za-z0-9]+|projects\/\d+/g,
          (token) => replacements.get(token) ?? '[redacted-account]',
        ),
        key,
      );
    },
    2,
  );
  if (serialized === undefined) throw new TypeError('The recording is not JSON serializable.');
  return serialized;
}
