import { ChartNotFoundError, StoreUnavailableError } from './errors';
import type { ChartMeta, ChartRecord, ChartStore } from './types';
import { errorFor } from './wire';

export function createHttpStore(
  base: string,
  options: {
    fetch: typeof fetch;
    token: string;
    /** Fetch ./ and read its tag through readServerTag; null means no usable token. */
    reloadToken: () => Promise<string | null>;
  },
): ChartStore & { kind: 'http'; folderProblems(): string[] } {
  const origin = new URL(base).origin;
  const root = `${base.replace(/\/$/, '')}/_studio/v1`;
  const send = options.fetch;
  let token = options.token;
  let problems: string[] = [];

  async function request(path: string, init: RequestInit = {}): Promise<Response> {
    const run = async () => {
      const headers = new Headers(init.headers);
      headers.set('X-OpenStudio-Token', token);
      if (init.method && init.method !== 'GET') headers.set('Origin', origin);
      try {
        return await send(`${root}${path}`, { ...init, headers });
      } catch (cause) {
        throw new StoreUnavailableError(
          'OpenStudio on this computer stopped. Start it again to save.',
          { cause },
        );
      }
    };
    let response = await run();
    if (response.status === 403) {
      let refreshed: string | null;
      try {
        refreshed = await options.reloadToken();
      } catch (cause) {
        throw new StoreUnavailableError('OpenStudio could not refresh its connection.', { cause });
      }
      if (!refreshed)
        throw new StoreUnavailableError('OpenStudio could not refresh its connection.');
      token = refreshed;
      response = await run();
    }
    if (!response.ok) {
      if (response.status === 403)
        throw new StoreUnavailableError(
          'OpenStudio refused its connection after refreshing the token.',
        );
      let body: unknown;
      try {
        body = await response.json();
      } catch (cause) {
        throw new StoreUnavailableError(
          `OpenStudio returned an unreadable error (HTTP ${response.status}).`,
          { cause },
        );
      }
      throw errorFor(response.status, body);
    }
    return response;
  }

  const chartPath = (id: string) => `/charts/${encodeURIComponent(id)}`;
  return {
    kind: 'http',
    folderProblems: () => [...problems],
    async list({ includeDeleted } = {}) {
      const response = await request(`/charts${includeDeleted ? '?includeDeleted=1' : ''}`);
      const page: { charts: ChartMeta[]; misnamed: string[] } = await response.json();
      problems = [...page.misnamed];
      return page.charts;
    },
    async get(id): Promise<ChartRecord | null> {
      try {
        return await (await request(chartPath(id))).json();
      } catch (error) {
        if (error instanceof ChartNotFoundError) return null;
        throw error;
      }
    },
    async getMeta(id): Promise<ChartMeta | null> {
      try {
        return await (await request(`${chartPath(id)}/meta`)).json();
      } catch (error) {
        if (error instanceof ChartNotFoundError) return null;
        throw error;
      }
    },
    async put(record, { expectedRevision } = {}): Promise<ChartMeta> {
      const headers = new Headers({ 'Content-Type': 'text/plain' });
      if (expectedRevision === null) headers.set('If-None-Match', '*');
      else headers.set('If-Match', expectedRevision === undefined ? '*' : `"${expectedRevision}"`);
      return await (
        await request(chartPath(record.meta.id), { method: 'PUT', headers, body: record.body })
      ).json();
    },
    async delete(id, at) {
      await request(`${chartPath(id)}?at=${encodeURIComponent(at)}`, { method: 'DELETE' });
    },
    async restore(id) {
      await request(`${chartPath(id)}/restore`, { method: 'POST' });
    },
    async purge(before, { keep } = {}) {
      const response = await request('/purge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ before, keep }),
      });
      const result: { purged: number } = await response.json();
      return result.purged;
    },
  };
}
