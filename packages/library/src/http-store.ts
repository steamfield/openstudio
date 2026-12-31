/** Adapts chart and private assistant HTTP resources to the library store contract. */

import { isPlainObject, isStringList } from '@openstudio/core/project-format/fields';
import { type AssistantRecord, assistantPart, parseAssistantRecord } from './assistant-record';
import { ChartNotFoundError, StoreUnavailableError } from './errors';
import { createHttpProjects } from './http-projects';
import { createServedRequest, type StoreToken } from './served-request';
import type { ChartMeta, ChartRecord, ChartStore } from './types';
import { isChartMeta } from './wire';

const KEEPALIVE_LIMIT = 60 * 1024;

/** Preserves the chart store's credential type import path. */
export type { StoreToken } from './served-request';

/**
 * Creates a token-authenticated store over the served chart resources.
 * @throws TypeError when the base URL is invalid.
 * Store methods reject with typed access, storage and format refusals from the server.
 */
export function createHttpStore(
  base: string,
  options: {
    fetch: typeof fetch;
    token: StoreToken;
  },
): ChartStore & { kind: 'http'; folderProblems(): string[] } {
  const { request, readJson } = createServedRequest(base, options);
  let problems: string[] = [];

  const chartPath = (id: string) => `/charts/${encodeURIComponent(id)}`;

  async function readMeta(response: Response, id: string): Promise<ChartMeta> {
    const meta = await readJson<unknown>(response);
    if (!isChartMeta(meta) || meta.id !== id)
      throw new StoreUnavailableError(
        'OpenStudio could not read the chart metadata. Reload the page and try again.',
        { cause: { status: response.status, body: meta } },
      );
    return meta;
  }

  async function getAssistant(id: string): Promise<AssistantRecord | null> {
    const assistant = await readJson<unknown>(await request(`${chartPath(id)}/assistant`));
    return assistant === null ? null : parseAssistantRecord(assistant);
  }

  async function putAssistant(id: string, assistant: AssistantRecord | null): Promise<void> {
    await request(`${chartPath(id)}/assistant`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(assistant),
    });
  }

  return {
    kind: 'http',
    projects: createHttpProjects({ request, readJson }),
    folderProblems: () => [...problems],
    async list({ includeDeleted } = {}) {
      const response = await request(`/charts${includeDeleted ? '?includeDeleted=1' : ''}`);
      const page = await readJson<unknown>(response);
      if (
        !isPlainObject(page) ||
        !Array.isArray(page.charts) ||
        !page.charts.every(isChartMeta) ||
        !isStringList(page.misnamed)
      )
        throw new StoreUnavailableError(
          'OpenStudio could not read the chart list. Reload the page and try again.',
          { cause: { status: response.status, body: page } },
        );
      problems = [...page.misnamed];
      return page.charts;
    },
    async get(id): Promise<ChartRecord | null> {
      try {
        const response = await request(chartPath(id));
        const record = await readJson<unknown>(response);
        if (
          !isPlainObject(record) ||
          !isChartMeta(record.meta) ||
          record.meta.id !== id ||
          typeof record.body !== 'string'
        )
          throw new StoreUnavailableError(
            'OpenStudio could not read the chart. Reload the page and try again.',
            { cause: { status: response.status, id } },
          );
        let assistant: Awaited<ReturnType<typeof assistantPart>> = {};
        try {
          assistant = await assistantPart(() => getAssistant(id));
        } catch (error) {
          // A failed read is not "no record": saving after it would clear the stored one.
          if (!(error instanceof ChartNotFoundError)) throw error;
          console.warn('Could not read the chart assistant record.', {
            errorClass: error.constructor.name,
          });
        }
        if (assistant.assistantUnreadable)
          console.warn('Could not read the chart assistant record.', {
            errorClass: 'AssistantRecordError',
          });
        return { meta: record.meta, body: record.body, ...assistant };
      } catch (error) {
        if (error instanceof ChartNotFoundError) return null;
        throw error;
      }
    },
    async getMeta(id): Promise<ChartMeta | null> {
      try {
        return await readMeta(await request(`${chartPath(id)}/meta`), id);
      } catch (error) {
        if (error instanceof ChartNotFoundError) return null;
        throw error;
      }
    },
    async put(record, { expectedRevision } = {}): Promise<ChartMeta> {
      const assistant =
        record.assistant == null ? record.assistant : parseAssistantRecord(record.assistant);
      const headers = new Headers({ 'Content-Type': 'text/plain' });
      if (expectedRevision === null) headers.set('If-None-Match', '*');
      else headers.set('If-Match', expectedRevision === undefined ? '*' : `"${expectedRevision}"`);
      const meta = await readMeta(
        await request(chartPath(record.meta.id), {
          method: 'PUT',
          headers,
          body: record.body,
          // UTF-8 needs at least one byte per code unit. Avoid encoding large saves again.
          ...(record.body.length < KEEPALIVE_LIMIT &&
          new TextEncoder().encode(record.body).byteLength < KEEPALIVE_LIMIT
            ? { keepalive: true }
            : {}),
        }),
        record.meta.id,
      );
      if (assistant !== undefined) await putAssistant(record.meta.id, assistant);
      return meta;
    },
    getAssistant,
    putAssistant,
    async delete(id, at) {
      await request(`${chartPath(id)}?at=${encodeURIComponent(at)}`, { method: 'DELETE' });
    },
    async restore(id) {
      await request(`${chartPath(id)}/restore`, { method: 'POST' });
    },
    async purge(before, { keep, only } = {}) {
      const response = await request('/purge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ before, keep, only }),
      });
      const result = await readJson<{ purged: number }>(response);
      return result.purged;
    },
  };
}
