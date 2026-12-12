import { expect, test } from 'bun:test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { tempFolder } from './temp-folder';

const made: string[] = [];

test('a temp folder exists, is empty and sits in the OS temp folder during the test', () => {
  const folder = tempFolder('openstudio-temp-helper-');
  made.push(folder);
  expect(folder.startsWith(join(tmpdir(), 'openstudio-temp-helper-'))).toBe(true);
  writeFileSync(join(folder, 'note.txt'), 'kept while the test runs');
  expect(readFileSync(join(folder, 'note.txt'), 'utf8')).toBe('kept while the test runs');
});

test('the folder and its contents are gone once the test has finished', () => {
  expect(made).toHaveLength(1);
  expect(existsSync(made[0])).toBe(false);
});

test('each call makes its own folder and both are removed', () => {
  const first = tempFolder('openstudio-temp-helper-');
  const second = tempFolder('openstudio-temp-helper-');
  made.push(first, second);
  expect(first).not.toBe(second);
  expect(existsSync(first) && existsSync(second)).toBe(true);
});

test('both folders of the previous test are gone', () => {
  expect(made).toHaveLength(3);
  expect(made.slice(1).map((folder) => existsSync(folder))).toEqual([false, false]);
});
