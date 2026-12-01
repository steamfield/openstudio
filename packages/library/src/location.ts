import { isPlainObject } from '@openstudio/core/project-format/fields';

export interface ServerTag {
  token: string;
  folder: string;
  version: string;
}

export type StoreLocation =
  | { kind: 'browser' }
  | { kind: 'folder'; path: string }
  | { kind: 'server'; host: string };

/** Accepts a DOM-decoded content value or the escaped attribute value from fetched HTML. */
export function readServerTag(content: string | null): ServerTag | null {
  if (typeof content !== 'string') return null;
  const parse = (text: string): unknown => {
    try {
      return JSON.parse(text);
    } catch (error) {
      if (error instanceof SyntaxError) return null;
      throw error;
    }
  };
  const entities: Record<string, string> = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
  };
  // Parse before decoding so a literal entity in an already-decoded folder name stays literal.
  const value =
    parse(content) ??
    parse(content.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => entities[entity] ?? entity));
  if (
    !isPlainObject(value) ||
    typeof value.token !== 'string' ||
    !value.token ||
    typeof value.folder !== 'string' ||
    typeof value.version !== 'string'
  )
    return null;
  return { token: value.token, folder: value.folder, version: value.version };
}
