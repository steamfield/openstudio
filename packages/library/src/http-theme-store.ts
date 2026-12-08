/** Adapts the served theme resources to the shared theme store contract. */

import { isPlainObject } from '@openstudio/core/project-format/fields';
import { ThemeFormatError } from '@openstudio/core/theme/parse';
import { StoreUnavailableError } from './errors';
import { createServedRequest, type StoreToken } from './served-request';
import { ThemeAssetMissingError, ThemeNotFoundError } from './theme-errors';
import { THEME_ASSET_ID_PATTERN, THEME_ID_PATTERN } from './theme-ids';
import type { ThemeRecord, ThemeStore } from './theme-types';
import { isThemeMeta } from './wire';

/** Checks the complete record shape before accepting a theme response. */
function isRecord(value: unknown): value is ThemeRecord {
  return isPlainObject(value) && typeof value.body === 'string' && isThemeMeta(value.meta);
}

/** Creates a theme store using the served client's shared authentication path.
 * @throws TypeError when the base URL is invalid.
 * @throws SignedOutError, ForbiddenError, StoreStoppedError or StoreUnavailableError on access or connection failures.
 * @throws ThemeNotFoundError, ThemeAssetMissingError, ThemeNotAllowedError, StaleThemeError, ThemeFormatError, ImportRefusedError or StoreFullError for refused writes.
 */
export function createHttpThemeStore(
  base: string,
  options: { fetch: typeof fetch; token: StoreToken },
): ThemeStore & { kind: 'http' } {
  const { request, readJson } = createServedRequest(base, options);
  const themePath = (id: string) => `/themes/${encodeURIComponent(id)}`;

  /** Reads a response with its resource's shape and corrective refusal sentence.
   * @throws StoreUnavailableError when JSON cannot be read or its shape is malformed.
   */
  async function readChecked<T>(
    response: Response,
    accepts: (value: unknown) => value is T,
    resource: string,
  ): Promise<T> {
    const message = `OpenStudio could not read the ${resource}. Reload the page and try again.`;
    let value: unknown;
    try {
      value = await readJson<unknown>(response);
    } catch (cause) {
      if (!(cause instanceof StoreUnavailableError)) throw cause;
      throw new StoreUnavailableError(message, { cause });
    }
    if (!accepts(value))
      throw new StoreUnavailableError(message, { cause: { status: response.status, body: value } });
    return value;
  }

  return {
    kind: 'http',
    async list() {
      const page = await readChecked(
        await request('/themes'),
        (value): value is { themes: ThemeRecord[] } =>
          isPlainObject(value) && Array.isArray(value.themes) && value.themes.every(isRecord),
        'theme list',
      );
      return page.themes;
    },
    async get(id) {
      if (!THEME_ID_PATTERN.test(id)) return null;
      try {
        return await readChecked(await request(themePath(id)), isRecord, 'theme');
      } catch (error) {
        if (error instanceof ThemeNotFoundError) return null;
        throw error;
      }
    },
    async put(record, { expectedRevision } = {}) {
      const input = structuredClone(record);
      if (!THEME_ID_PATTERN.test(input.meta.id)) {
        throw new ThemeFormatError(
          'Theme ids can be at most 100 characters: lowercase letters, digits and hyphens.',
        );
      }
      const body = JSON.stringify({ body: input.body, updatedAt: input.meta.updatedAt });
      const headers = new Headers({ 'Content-Type': 'application/json' });
      if (expectedRevision === null) headers.set('If-None-Match', '*');
      else if (expectedRevision !== undefined) headers.set('If-Match', `"${expectedRevision}"`);
      return readChecked(
        await request(themePath(input.meta.id), {
          method: 'PUT',
          headers,
          body,
        }),
        isThemeMeta,
        'theme metadata',
      );
    },
    async delete(id, { expectedRevision } = {}) {
      if (!THEME_ID_PATTERN.test(id)) throw new ThemeNotFoundError(id);
      const headers = new Headers();
      if (expectedRevision !== undefined) headers.set('If-Match', `"${expectedRevision}"`);
      await request(themePath(id), { method: 'DELETE', headers });
    },
    async getDefaultId() {
      return (
        await readChecked(
          await request('/theme-default'),
          (value): value is { id: string | null } =>
            isPlainObject(value) && (value.id === null || typeof value.id === 'string'),
          'default theme',
        )
      ).id;
    },
    async setDefaultId(id) {
      await request('/theme-default', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
    },
    async putAsset(file) {
      return (
        await readChecked(
          await request('/theme-assets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: file,
          }),
          (value): value is { id: string } =>
            isPlainObject(value) &&
            typeof value.id === 'string' &&
            THEME_ASSET_ID_PATTERN.test(value.id),
          'font asset id',
        )
      ).id;
    },
    async getAsset(id) {
      if (!THEME_ASSET_ID_PATTERN.test(id)) return null;
      try {
        return await (await request(`/theme-assets/${encodeURIComponent(id)}`)).blob();
      } catch (error) {
        if (error instanceof ThemeAssetMissingError) return null;
        throw error;
      }
    },
  };
}
