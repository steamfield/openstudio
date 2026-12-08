/** Checks the standalone account-page stylesheet against the editor's light token source. */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { PAGE_CSS } from '../../src/pages/styles';

/** Reads every declaration from the first light root block. */
function lightTokens(css: string) {
  const root = css.slice(css.indexOf(':root {')).split('}')[0] ?? '';
  return Object.fromEntries(
    [...root.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value?.trim()]),
  );
}

test('page color spacing and type tokens equal every editor light token', () => {
  const editor = readFileSync(
    new URL('../../../web/src/styles/tokens.css', import.meta.url),
    'utf8',
  );
  expect(lightTokens(PAGE_CSS)).toEqual(lightTokens(editor));
});
