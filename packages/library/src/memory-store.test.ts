import { describe, expect, it } from 'vitest';
import { describeChartStore } from '../test/describe-chart-store';
import { createMemoryStore } from './memory-store';

describeChartStore({ describe, it, expect }, createMemoryStore, 'caller-meta');

const noOp = () => {};
const noOpExpect = () => ({
  toBe: noOp,
  toBeNull: noOp,
  toBeUndefined: noOp,
  toEqual: noOp,
  toMatchObject: noOp,
  rejects: { toBeInstanceOf: noOp, toMatchObject: noOp },
});
const noOpRunner = { describe: noOp, it: noOp, expect: noOpExpect };

it('registers the shared core and the derived metadata variant', () => {
  const suites: string[] = [];
  const cases: string[] = [];
  const runner = {
    ...noOpRunner,
    describe: (name: string, run: () => void) => {
      suites.push(name);
      run();
    },
    it: (name: string) => {
      cases.push(name);
    },
  };
  describeChartStore(runner, createMemoryStore, 'derived-meta');
  expect(suites).toEqual(['shared core', 'derived meta']);
  expect(cases).toEqual([
    'reads metadata alone, deleted charts included, and null for an unknown id',
    'advances revisions on each write',
    'refuses a write at revision 0 and leaves the stored record intact',
    'refuses a write at revision null and leaves the stored record intact',
    'reports null metadata when the expected revision belongs to a missing chart',
    'advances revisions on delete and restore and retains the same body',
    'rejects a conditional write against deleted metadata and only restore clears deletion',
    'purges both parts of only charts deleted before the cutoff',
    'returns copies from put, get, getMeta and list',
    'derives the returned metadata from the stored body and the injected clock',
    'advances revision and retains creation time when a later body replaces the first',
    'reads back the same parsed project even when storage reformats its text',
    'lists by the advancing clock, excluding deleted charts unless requested',
  ]);
});
