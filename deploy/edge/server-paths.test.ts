/** The Worker's own path list and the one Workers assets uses to decide when to run it. */

import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SERVER_PATHS } from './server-paths';

test('wrangler.jsonc runs the Worker first for exactly the server paths the router forwards', () => {
  const config = Bun.JSONC.parse(
    readFileSync(join(import.meta.dir, '../../wrangler.jsonc'), 'utf8'),
  ) as { main?: string; assets?: { binding?: string; run_worker_first?: string[] } };

  expect({
    main: config.main,
    binding: config.assets?.binding,
    runWorkerFirst: config.assets?.run_worker_first,
  }).toEqual({
    main: './deploy/edge/router.ts',
    binding: 'ASSETS',
    runWorkerFirst: [...SERVER_PATHS],
  });
});
