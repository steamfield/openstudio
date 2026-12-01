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

expect(() => describeChartStore(noOpRunner, createMemoryStore, 'derived-meta')).toThrow(
  'derived-meta cases land in phase 2',
);

it('registers the shared core before refusing the derived metadata variant', () => {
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
  expect(() => describeChartStore(runner, createMemoryStore, 'derived-meta')).toThrow(
    'derived-meta cases land in phase 2',
  );
  expect(suites).toEqual(['shared core']);
  expect(cases).toEqual([
    'reads metadata alone, deleted charts included, and null for an unknown id',
    'advances revisions on each write',
    'refuses a write at revision 0 and leaves the stored record intact',
    'refuses a write at revision null and leaves the stored record intact',
    'reports null metadata when the expected revision belongs to a missing chart',
    'lists metadata newest first, excluding deleted charts unless requested',
    'advances revisions on delete and restore and retains the same body',
    'rejects a conditional write against deleted metadata and only restore clears deletion',
    'purges both parts of only charts deleted before the cutoff',
    'returns copies from put, get, getMeta and list',
  ]);
});
