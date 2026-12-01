/**
 * Creates fresh apps with isolated notes stores and captured logger records for integration
 * tests. It also builds JSON request options shared by the HTTP and socket checks.
 */

import { resolve } from 'node:path';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../src/app';
import { createLogger } from '../../src/logging';
import { createMemoryNotes, type NotesStore } from '../../src/services/notes';

export type LogRecord = Record<string, unknown> & {
  level: string;
  msg: string;
};

/** A fresh app with its own store and a logger whose records the test can read. */
export function testApp(options: { notes?: NotesStore; maxBodyBytes?: number } = {}) {
  const records: LogRecord[] = [];
  const logger = createLogger('debug', {
    write: (line: string) => {
      records.push(JSON.parse(line) as LogRecord);
    },
  });
  const app = createApp({
    mode: 'local',
    folder: '/tmp/example',
    token: 'test-token',
    version: 'test-version',
    assets: { dir: resolve(import.meta.dirname, '../fixtures/assets') },
    store: createMemoryStore(),
    maxBodyBytes: options.maxBodyBytes ?? 65_536,
    logger,
    notes: options.notes ?? createMemoryNotes(),
  });
  const request = app.request.bind(app);
  app.request = (input, init, env, executionCtx) => {
    const headers = new Headers(init?.headers);
    headers.set('host', '127.0.0.1');
    return request(input, { ...init, headers }, env, executionCtx);
  };
  const requests = () => records.filter((record) => record.msg === 'request');
  return { app, records, requests };
}

export const jsonBody = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
