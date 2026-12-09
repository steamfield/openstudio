/** Validates theme records and orders body and font asset lifetimes. */

import { parseTheme, ThemeFormatError } from '@openstudio/core/theme/parse';
import { BUILT_IN_IDS, type StudioTheme } from '@openstudio/core/theme/types';
import { StaleThemeError, ThemeNotAllowedError } from './theme-errors';
import type { ThemeMeta, ThemeRecord } from './theme-types';

type StoredThemeMeta = ThemeMeta & { deletedAt?: number };

/** Reads a theme body while preserving damaged and newer records for recovery. */
export function bodyState(body: string): {
  status: ThemeMeta['status'];
  theme: StudioTheme | null;
} {
  try {
    const value: unknown = JSON.parse(body);
    if (
      value &&
      typeof value === 'object' &&
      'version' in value &&
      typeof value.version === 'number' &&
      value.version > 1
    )
      return { status: 'newer', theme: null };
    return { status: 'ok', theme: parseTheme(value) };
  } catch {
    // Invalid bodies remain in the library so they can be recovered or removed.
    return { status: 'damaged', theme: null };
  }
}

/** Reads unique font asset references from a body, including recoverable damaged themes. */
export function themeAssetIds(body: string): string[] {
  try {
    const value: unknown = JSON.parse(body);
    if (!value || typeof value !== 'object' || !('fonts' in value) || !Array.isArray(value.fonts))
      return [];
    return [
      ...new Set(
        value.fonts.flatMap((font: unknown) =>
          font && typeof font === 'object' && 'assetId' in font && typeof font.assetId === 'string'
            ? [font.assetId]
            : [],
        ),
      ),
    ];
  } catch {
    // An unparsable body cannot name any recoverable asset references.
    return [];
  }
}

/** Derives readable metadata from the body without changing the stored metadata. */
export function checkedMeta(record: ThemeRecord, revision: number): ThemeMeta {
  const { status, theme } = bodyState(record.body);
  return {
    ...structuredClone(record.meta),
    revision,
    id: theme?.id ?? record.meta.id,
    name: theme?.name ?? record.meta.name,
    status,
    assetIds: themeAssetIds(record.body),
    editable: true,
  };
}

/** Refuses writes to reserved built-in theme ids.
 * @throws ThemeNotAllowedError when the id belongs to a built-in theme. */
export function allowWrite(id: string) {
  if (BUILT_IN_IDS.some((builtIn) => builtIn === id)) throw new ThemeNotAllowedError();
}

/** Validates a theme write and derives its metadata.
 * @throws ThemeNotAllowedError when the id belongs to a built-in theme.
 * @throws ThemeFormatError when the body is invalid or its id differs from the metadata. */
export function incomingMeta(record: ThemeRecord): ThemeMeta {
  allowWrite(record.meta.id);
  let value: unknown;
  try {
    value = JSON.parse(record.body);
  } catch (cause) {
    throw new ThemeFormatError('This theme is not valid JSON. Check the file and try again.', {
      cause,
    });
  }
  parseTheme(value);
  const meta = checkedMeta(record, 0);
  if (meta.id !== record.meta.id) {
    throw new ThemeFormatError(
      `The theme's "id" field must match its metadata id “${record.meta.id}” (received “${meta.id}”).`,
    );
  }
  return meta;
}

/** Refuses a write whose expected revision differs from the live record.
 * @throws StaleThemeError with isolated current metadata when the revision differs. */
export function checkRevision(
  current: StoredThemeMeta | null,
  expected: number | null | undefined,
) {
  const live = current?.deletedAt === undefined ? current : null;
  if (expected !== undefined && expected !== (live?.revision ?? null))
    throw new StaleThemeError('This theme was changed in another tab.', structuredClone(live));
}

/** Orders a saved body at or after every asset it references. */
export function bodyTime(assets: ({ addedAt: number } | undefined)[], now: number): number {
  return assets.reduce((time, asset) => Math.max(time, asset?.addedAt ?? 0), now);
}

/** Orders an upload after every saved body using it, including same-millisecond uploads. */
export function assetTime(
  id: string,
  bodies: { body: string; storedAt: number }[],
  previous: { addedAt: number } | undefined,
  now: number,
): number {
  // Order a re-upload after the bodies using it, even within the same millisecond.
  return bodies.reduce(
    (time, entry) =>
      themeAssetIds(entry.body).includes(id) ? Math.max(time, (entry.storedAt ?? 0) + 1) : time,
    Math.max(now, previous?.addedAt ?? 0),
  );
}

/** Addresses asset bytes by their lowercase hex SHA-256 digest.
 * @throws When reading or hashing the asset bytes fails. */
export async function hashAsset(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
