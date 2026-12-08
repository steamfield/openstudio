/** Checks the memory adapter against every shared theme storage rule. */

import { describe, expect, it } from 'vitest';
import { describeThemeStore } from '../test/describe-theme-store';
import { createMemoryThemeStore } from './memory-theme-store';

describeThemeStore({ describe, it, expect }, createMemoryThemeStore);

it('registers every shared case for a test runner', () => {
  const cases: string[] = [];
  describeThemeStore(
    {
      describe: (_name, run) => run(),
      it: (name) => {
        cases.push(name);
      },
      expect,
    },
    createMemoryThemeStore,
  );
  expect(cases).toEqual([
    'reads and lists a new theme at revision one and advances an accepted edit',
    'rejects stale puts and deletes with the current metadata without changing the record',
    'reports missing deletes and puts expecting an existing revision',
    'refuses writes and deletes of every reserved id',
    'addresses assets by hex SHA-256 of their bytes and reads their exact content',
    'keeps pending uploads and collects only references dropped by the changed theme',
    'retains a revision floor across deletion and recreation of the same id',
    'derives readable metadata names from the body on put, get and list',
    'refuses a write whose metadata id differs from its readable body id',
    'keeps stored metadata intact when a caller edits a stale-write error',
    'stores and clears the default id independently of themes',
    'refuses invalid bodies without storing a record',
    'refuses missing font assets without changing the record or collecting stored assets',
    'clears a deleted default while keeping another theme’s default',
    'isolates stored metadata from mutations of inputs and returned values',
  ]);
});
