/** Pins the diagnostic helper shared by HTTP and streaming failures. */

import { expect, test } from 'bun:test';
import { createLogger, logUnhandledError } from '../../../src/logging';

test('shared error logging keeps classes, cause code and frames without either secret message', () => {
  const records: Record<string, unknown>[] = [];
  const logger = createLogger('debug', {
    write: (line) => {
      records.push(JSON.parse(line));
    },
  });
  const cause = Object.assign(new Error('secret-cause-message'), { code: 'EIO' });
  const error = new TypeError('secret-key-message', { cause });
  error.stack =
    'TypeError: secret-key-message\n    at publicCall (/safe.ts:1:2)\nsecret-cause-message\n    at route (/route.ts:2:3)';
  logUnhandledError(logger, error, 'logging-test');
  expect(records.map(({ time, ...record }) => record)).toEqual([
    {
      level: 'error',
      msg: 'unhandled error',
      requestId: 'logging-test',
      errorClass: 'TypeError',
      causeClass: 'Error',
      causeCode: 'EIO',
      stack: '    at publicCall (/safe.ts:1:2)\n    at route (/route.ts:2:3)',
    },
  ]);
});
