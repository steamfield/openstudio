/** Identifies browser, folder and accounts-mode chart stores from the page tag. */
import { isPlainObject } from '@openstudio/core/project-format/fields';

/**
 * The page tag a server injects. In accounts mode `token` is the session's CSRF value, `folder`
 * is the public host and `mode` is `'accounts'`; local and shared-token pages omit `mode`.
 */
export interface ServerTag {
  token: string;
  folder: string;
  version: string;
  mode?: 'accounts';
  /** Direct accounts pages bind a refreshed credential to the member who opened the tab. */
  memberId?: string;
}

/** The location where the chart library persists its projects. */
export type StoreLocation =
  { kind: 'browser' } | { kind: 'folder'; path: string } | { kind: 'server'; host: string };

/** Whether charts live behind a server (a local folder or an accounts-mode server). */
export function served(location: StoreLocation): boolean {
  return location.kind === 'folder' || location.kind === 'server';
}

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
    typeof value.version !== 'string' ||
    (value.mode !== undefined && value.mode !== 'accounts')
  )
    return null;
  return {
    token: value.token,
    folder: value.folder,
    version: value.version,
    ...(value.mode === 'accounts' ? { mode: value.mode } : {}),
    ...(value.mode === 'accounts' &&
      typeof value.memberId === 'string' &&
      value.memberId && { memberId: value.memberId }),
  };
}
