/**
 * The browser tests that hold module requests run in their own serial project
 * (NETWORK_HOLD_TESTS in vitest.config.ts), because parallel files share one
 * DevTools session. A new file that calls a hold helper must join that list.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { NETWORK_HOLD_TESTS } from '../../vitest.config';

const ROOT = path.resolve(import.meta.dirname, '../..');
const HOLD_CALL = /\b(?:holdRendererChunk|holdMotionChunk|holdMotionUntilReleased)\(/;

function browserTests(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return browserTests(file);
    return entry.name.endsWith('.browser.test.tsx') ? [path.relative(ROOT, file)] : [];
  });
}

it('runs exactly the browser tests that hold a module request in the serial network project', () => {
  const holding = browserTests(path.join(ROOT, 'src'))
    .filter((file) => HOLD_CALL.test(readFileSync(path.join(ROOT, file), 'utf8')))
    .sort();
  expect(holding).toEqual([...NETWORK_HOLD_TESTS].sort());
});
