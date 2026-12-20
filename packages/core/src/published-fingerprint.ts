/**
 * A short, synchronous digest of the saved inputs that change what a reader of a published chart
 * sees (RFC 28, "Routes and records"). The server stores it at publish and the editor compares it
 * after each save to show "Unpublished changes".
 */
import { withoutBundledGeometry } from './geography/reference';
import type { StudioProject } from './project';

/**
 * The parts of a project a published page is built from. The source rows, recipe, assistant
 * origin, social layouts and the writer's version are left out: the prepared rows are in the
 * spec, and the rest never reaches a reader.
 */
function readerInputs(project: StudioProject) {
  // A map's bundled boundaries are attached at load time and never saved, so an attached and an
  // unattached copy of the same chart must give the same digest.
  const saved = withoutBundledGeometry(project);
  return {
    spec: saved.spec,
    published: saved.published,
    theme: saved.theme,
    geography: saved.geography,
    sequence: saved.sequence,
    sourceKey: saved.sourceKey,
    sourceFields: saved.sourceFields,
  };
}

/** JSON with object keys sorted, so two equal projects built in a different order match. */
function canonicalJSON(value: unknown): string {
  if (Array.isArray(value))
    return `[${value.map((item) => canonicalJSON(item ?? null)).join(',')}]`;
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  const entries = Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJSON(item)}`).join(',')}}`;
}

/**
 * A 64-bit digest of `text` as 16 hex digits: two 32-bit multiply-xorshift lanes (the cyrb53
 * construction, without the truncation to 53 bits). For change detection, not security.
 */
function digest64(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex = (lane: number) => (lane >>> 0).toString(16).padStart(8, '0');
  return `${hex(h2)}${hex(h1)}`;
}

/**
 * The saved inputs that change the published result, as 16 hex digits. Ignores the runtime, the
 * preview width, whether a map's boundaries are attached, and metadata such as the writer's version.
 * @throws Never.
 */
export function publishedFingerprint(project: StudioProject): string {
  return digest64(canonicalJSON(readerInputs(project)));
}
