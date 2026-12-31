/** Pins the accounts-mode HTTP paths and response statuses through createApp. */
import { afterAll, expect, test } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../../src/app';
import type { Backups } from '../../../src/backup';
import { createLogger } from '../../../src/logging';
import { accountsDeps, setUp, signIn } from '../../helpers/accounts';

const deps = accountsDeps();
afterAll(() => deps.db.close());

test('accounts OpenAPI documents every path and the account guard refusals', async () => {
  await setUp(deps);
  const browser = await signIn(deps, 'ada@example.org');
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    operations: {
      system: { startedAt: 1000, rssBytes: () => 0, diskSpace: async () => null },
      backupDirectory: '/charts/backups',
      docker: false,
      backups: {
        directory: '/charts/backups',
        async take(): ReturnType<Backups['take']> {
          throw new Error('not implemented');
        },
      },
    },
    token: '',
    folder: '/charts',
    version: 'test',
    store: createMemoryStore(),
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
  });
  const response = await app.request(`${deps.site.origin}/openapi.json`, {
    headers: { host: deps.site.host, cookie: browser.cookie },
  });
  const doc: { paths: Record<string, Record<string, { responses: Record<string, unknown> }>> } =
    await response.json();
  expect(response.status).toBe(200);
  expect(
    Object.fromEntries(
      Object.entries(doc.paths).map(([path, methods]) => [
        path,
        Object.fromEntries(
          Object.entries(methods).map(([method, operation]) => [
            method,
            Object.keys(operation.responses).sort(),
          ]),
        ),
      ]),
    ),
  ).toEqual({
    '/_studio/v1/assistant': { get: ['200', '400', '401', '500', '503'] },
    '/_studio/v1/admin/assistant': {
      get: ['200', '400', '401', '403', '500', '503'],
      put: ['200', '400', '401', '403', '415', '500', '503'],
    },
    '/_studio/v1/admin/assistant/keys/{provider}': {
      put: ['200', '400', '401', '403', '415', '500', '502', '503'],
      delete: ['204', '400', '401', '403', '404', '500', '503'],
    },
    '/_studio/v1/admin/assistant/catalog/{provider}': {
      get: ['200', '400', '401', '403', '404', '500', '502', '503'],
    },
    '/_studio/v1/admin/assistant/models': {
      put: ['200', '400', '401', '403', '415', '500', '503'],
    },
    '/_studio/v1/assistant/turn': {
      post: ['200', '400', '401', '403', '409', '413', '415', '429', '500', '503'],
    },
    '/_studio/v1/me/assistant-usage': { get: ['200', '400', '401', '500', '503'] },
    '/_studio/v1/admin/assistant/usage': { get: ['200', '400', '401', '403', '500', '503'] },
    '/_studio/v1/admin/assistant/limits/{memberId}': {
      put: ['200', '400', '401', '403', '404', '415', '500', '503'],
      delete: ['204', '400', '401', '403', '404', '500', '503'],
    },
    '/_studio/v1/admin/sign-in': {
      get: ['200', '400', '401', '403', '500', '503'],
      put: ['200', '400', '401', '403', '415', '500', '503'],
    },
    '/_studio/v1/admin/system': { get: ['200', '400', '401', '403', '500', '503'] },
    '/_studio/v1/backups': { post: ['201', '401', '403', '409', '500', '503', '507'] },
    '/_studio/v1/health': { get: ['200'] },
    '/_studio/v1/presence': { put: ['204', '400', '403', '413', '415', '421'] },
    '/_studio/v1/charts': { get: ['200', '400', '500'] },
    '/_studio/v1/charts/{id}': {
      get: ['200', '404', '500'],
      put: ['200', '400', '404', '409', '412', '413', '422', '500', '507'],
      delete: ['204', '400', '404', '409', '500', '507'],
    },
    '/_studio/v1/charts/{id}/assistant': {
      get: ['200', '400', '404', '500'],
      put: ['204', '400', '404', '413', '415', '500', '507'],
    },
    '/_studio/v1/charts/{id}/last-agent-edit': { get: ['200', '404', '500'] },
    '/_studio/v1/charts/{id}/meta': { get: ['200', '404', '500'] },
    '/_studio/v1/charts/{id}/restore': { post: ['204', '404', '409', '500', '507'] },
    '/_studio/v1/purge': { post: ['200', '400', '403', '413', '415', '500', '507'] },
    '/_studio/v1/charts/{id}/project': {
      put: ['204', '400', '404', '413', '415', '422', '500', '507'],
    },
    '/_studio/v1/projects': {
      get: ['200', '400', '500'],
      post: ['201', '400', '413', '415', '422', '500', '507'],
    },
    '/_studio/v1/projects/{id}': {
      patch: ['200', '400', '403', '413', '415', '422', '500', '507'],
      delete: ['200', '400', '403', '422', '500', '507'],
    },
    '/_studio/v1/projects/restore': {
      post: ['200', '400', '403', '413', '415', '422', '500', '507'],
    },
    '/_studio/v1/me': {
      get: ['200', '400', '401', '404', '500', '503'],
      put: ['200', '400', '401', '403', '404', '415', '500', '503'],
    },
    '/_studio/v1/me/password': {
      post: ['204', '400', '401', '403', '404', '415', '429', '500', '503'],
    },
    '/_studio/v1/me/tokens': {
      get: ['200', '400', '401', '500', '503'],
      post: ['201', '400', '401', '403', '415', '500', '503'],
    },
    '/_studio/v1/me/tokens/{id}': { delete: ['204', '400', '401', '403', '404', '500', '503'] },
    '/_studio/v1/admin/members': { get: ['200', '400', '401', '403', '500', '503'] },
    '/_studio/v1/admin/members/{id}/role': {
      put: ['200', '400', '401', '403', '404', '409', '415', '500', '503'],
    },
    '/_studio/v1/admin/members/{id}': {
      delete: ['204', '400', '401', '403', '404', '409', '500', '503'],
    },
    '/_studio/v1/admin/members/{id}/reset': {
      post: ['201', '400', '401', '403', '404', '500', '503'],
    },
    '/_studio/v1/admin/invites': {
      get: ['200', '400', '401', '403', '500', '503'],
      post: ['201', '400', '401', '403', '409', '415', '500', '503'],
    },
    '/_studio/v1/admin/invites/{id}': { delete: ['204', '400', '401', '403', '404', '500', '503'] },
  });
});
