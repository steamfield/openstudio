/** Publication requests use the same credential and refusal path as chart saves. */
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { StoreUnavailableError } from './errors';
import type { PublicationSummary, PublishInput, PublishStatus } from './publishing';
import { createServedRequest, type StoreToken } from './served-request';

function invalid(): never {
  throw new StoreUnavailableError(
    'OpenStudio could not read the publishing response. Reload the page and try again.',
  );
}

function url(value: unknown) {
  if (typeof value !== 'string') return false;
  const parsed = URL.parse(value);
  return parsed?.protocol === 'https:' || parsed?.protocol === 'http:';
}
function summary(value: unknown): value is PublicationSummary {
  if (!isPlainObject(value)) return false;
  return (
    typeof value.chartId === 'string' &&
    typeof value.title === 'string' &&
    typeof value.published === 'boolean' &&
    typeof value.noindex === 'boolean' &&
    typeof value.version === 'number' &&
    Number.isSafeInteger(value.version) &&
    value.version >= 0 &&
    (value.url === null ? !value.published : url(value.url)) &&
    [value.publisher, value.publishedBy, value.fingerprint].every(
      (entry) => entry === null || typeof entry === 'string',
    ) &&
    (value.publishedAt === null || Number.isSafeInteger(value.publishedAt))
  );
}
function validStatus(value: unknown): value is PublishStatus {
  if (!summary(value) || !isPlainObject(value)) return false;
  const { snippets, versions } = value;
  if (
    ![value.enabled, value.canUnpublish, value.heightChanged, value.changed].every(
      (flag) => typeof flag === 'boolean',
    )
  )
    return false;
  if (
    value.published
      ? !isPlainObject(snippets) ||
        ![snippets.responsive, snippets.iframe, snippets.image].every(
          (text) => typeof text === 'string',
        )
      : snippets !== null
  )
    return false;
  if (
    !Array.isArray(versions) ||
    !versions.every(
      (item) =>
        isPlainObject(item) &&
        Number.isSafeInteger(item.version) &&
        Number.isSafeInteger(item.createdAt) &&
        url(item.url),
    )
  )
    return false;
  return true;
}

function status(value: unknown): PublishStatus {
  return validStatus(value) ? value : invalid();
}

/**
 * A new publication starts at expectedVersion zero. Removal also checks the observed version.
 * The returned methods reject malformed replies with StoreUnavailableError. Writes propagate
 * PublishRefusedError, StaleVersionError, StaleWriteError and render refusals from the server,
 * including EmbedRefusedError and GeographyLoadError. The client never retries a publish refusal.
 */
export function createHttpPublishing(options: {
  base: string;
  fetch: typeof fetch;
  token: StoreToken;
}) {
  const transport = createServedRequest(options.base, options);
  const path = (id: string) => `/charts/${encodeURIComponent(id)}/publish`;
  async function send(resource: string, init?: RequestInit) {
    return transport.readJson<unknown>(await transport.request(resource, init));
  }
  async function list(admin = false) {
    const result = await send(admin ? '/admin/published' : '/published');
    if (
      !isPlainObject(result) ||
      typeof result.enabled !== 'boolean' ||
      !Array.isArray(result.charts) ||
      !result.charts.every(summary)
    )
      return invalid();
    return { enabled: result.enabled, charts: result.charts };
  }
  async function configure(enabled: boolean) {
    const result = await send('/admin/published', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    if (!isPlainObject(result) || result.enabled !== enabled) return invalid();
    return { enabled };
  }
  return {
    list,
    configure,
    status: async (id: string) => status(await send(path(id))),
    publish: async (id: string, revision: number, input: PublishInput) =>
      status(
        await send(path(id), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'If-Match': `"${revision}"` },
          body: JSON.stringify(input),
        }),
      ),
    unpublish: async (id: string, version: number) =>
      status(await send(`${path(id)}?expectedVersion=${version}`, { method: 'DELETE' })),
  };
}
