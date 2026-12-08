/** Adapts the served theme resources to the shared theme store contract. */

import { isPlainObject } from '@openstudio/core/project-format/fields';
import { StoreUnavailableError } from './errors';
import type { StoreToken } from './http-store';
import { createServedRequest } from './served-request';
import { ThemeAssetMissingError, ThemeNotFoundError } from './theme-errors';
import type { ThemeMeta, ThemeRecord, ThemeStore } from './theme-types';

/** Checks the complete record shape before accepting a theme list from the server. */
function isRecord(value: unknown): value is ThemeRecord {
  if (!isPlainObject(value) || typeof value.body !== 'string' || !isPlainObject(value.meta))
    return false;
  const meta = value.meta;
  return (
    typeof meta.id === 'string' &&
    typeof meta.name === 'string' &&
    typeof meta.revision === 'number' &&
    Number.isFinite(meta.revision) &&
    typeof meta.updatedAt === 'number' &&
    Number.isFinite(meta.updatedAt) &&
    (meta.status === 'ok' || meta.status === 'damaged' || meta.status === 'newer') &&
    Array.isArray(meta.assetIds) &&
    meta.assetIds.every((id) => typeof id === 'string') &&
    typeof meta.editable === 'boolean'
  );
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
  return {
    kind: 'http',
    async list() {
      const response = await request('/themes');
      let page: unknown;
      try {
        page = await readJson<unknown>(response);
      } catch (cause) {
        if (!(cause instanceof StoreUnavailableError)) throw cause;
        throw new StoreUnavailableError(
          'OpenStudio could not read the theme list. Reload the page and try again.',
          { cause },
        );
      }
      if (!isPlainObject(page) || !Array.isArray(page.themes) || !page.themes.every(isRecord))
        throw new StoreUnavailableError(
          'OpenStudio could not read the theme list. Reload the page and try again.',
          { cause: { status: response.status, body: page } },
        );
      return page.themes;
    },
    async get(id) {
      try {
        return await readJson<ThemeRecord>(await request(themePath(id)));
      } catch (error) {
        if (error instanceof ThemeNotFoundError) return null;
        throw error;
      }
    },
    async put(record, { expectedRevision } = {}) {
      const input = structuredClone(record);
      const body = JSON.stringify({ body: input.body, updatedAt: input.meta.updatedAt });
      const headers = new Headers({ 'Content-Type': 'application/json' });
      if (expectedRevision === null) headers.set('If-None-Match', '*');
      else if (expectedRevision !== undefined) headers.set('If-Match', `"${expectedRevision}"`);
      return readJson<ThemeMeta>(
        await request(themePath(input.meta.id), {
          method: 'PUT',
          headers,
          body,
        }),
      );
    },
    async delete(id, { expectedRevision } = {}) {
      const headers = new Headers();
      if (expectedRevision !== undefined) headers.set('If-Match', `"${expectedRevision}"`);
      await request(themePath(id), { method: 'DELETE', headers });
    },
    async getDefaultId() {
      return (await readJson<{ id: string | null }>(await request('/theme-default'))).id;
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
        await readJson<{ id: string }>(
          await request('/theme-assets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: file,
          }),
        )
      ).id;
    },
    async getAsset(id) {
      try {
        return await (await request(`/theme-assets/${encodeURIComponent(id)}`)).blob();
      } catch (error) {
        if (error instanceof ThemeAssetMissingError) return null;
        throw error;
      }
    },
  };
}
