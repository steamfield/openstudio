/**
 * The browser tests that hold module requests run in their own serial project
 * (NETWORK_HOLD_TESTS in vitest.config.ts), because parallel files share one
 * DevTools session. A new file that calls a hold helper must join that list.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { NETWORK_HOLD_TESTS, projects } from '../../vitest.config';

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
  // The shared page setup must stay native in the DevTools project. MSW belongs only to
  // the normal browser project's additional setup, where it cannot preempt DevTools holds.
  expect(readFileSync(path.join(ROOT, 'src/test/browser-setup.ts'), 'utf8')).not.toContain(
    'wireBrowserNetwork(',
  );
  expect(
    projects.flatMap((project) =>
      typeof project === 'function'
        ? []
        : [{ name: project.test?.name, setupFiles: project.test?.setupFiles }],
    ),
  ).toEqual([
    {
      name: 'site-browser',
      setupFiles: [
        '../../scripts/vitest-browser-memory-setup.ts',
        './src/test/browser-setup.ts',
        './src/test/network-setup.ts',
      ],
    },
    {
      name: 'site-browser-network',
      setupFiles: ['../../scripts/vitest-browser-memory-setup.ts', './src/test/browser-setup.ts'],
    },
  ]);
});
