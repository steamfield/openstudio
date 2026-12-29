import { expect, it } from 'vitest';
import { ROWS_BLOCKED } from './assistant-copy';
import { resolveRows } from './row-permission';

it.each([
  [
    'the workspace blocks rows',
    { restriction: ROWS_BLOCKED, grant: true, saved: true },
    'blocked',
    false,
  ],
  ['the workspace settings are unknown', { restriction: 'Loading', saved: true }, 'off', false],
  ['one reply was granted rows', { grant: true, saved: false }, 'off', true],
  ['the chart shares rows', { saved: true }, 'chart', true],
  ['nothing allows rows', { saved: false }, 'off', false],
] as const)('resolves row sharing when %s', (_name, sources, state, send) => {
  expect(resolveRows(sources)).toEqual({ state, send });
});
