/** Checks that every test file under apps/web/src has a basename no other test file uses. */
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const SOURCE = path.resolve(import.meta.dirname, '..');
const TEST_FILE = /\.test\.tsx?$/;

it('gives every test file a basename no other test file uses', () => {
  const byName = new Map<string, string[]>();
  for (const entry of readdirSync(SOURCE, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !TEST_FILE.test(entry.name)) continue;
    const where = path.relative(SOURCE, path.join(entry.parentPath, entry.name));
    byName.set(entry.name, [...(byName.get(entry.name) ?? []), where]);
  }
  const shared = [...byName.values()].filter((paths) => paths.length > 1);
  expect(shared).toEqual([]);
});
