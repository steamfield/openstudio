/** Checks typed theme refusals and unexpected thrown values through the public classifier. */
import { ImportRefusedError } from '@openstudio/core/errors';
import { ForbiddenError, StoreStoppedError } from '@openstudio/library/errors';
import { expect, it, onTestFinished, vi } from 'vitest';
import { themeFailure } from './theme-failure';

it('theme permission, import and stopped refusals explain the problem without logging', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  expect([
    themeFailure(new ForbiddenError('Your role does not allow this.')),
    themeFailure(new ImportRefusedError('This theme file is too large.')),
    themeFailure(new StoreStoppedError('Network failed.'), { kind: 'folder', path: '/charts' }),
  ]).toEqual([
    'Your role does not allow this.',
    'This theme file is too large.',
    'OpenStudio on this computer stopped. Start it again, then try again.',
  ]);
  expect(log.mock.calls).toEqual([]);
});

it('unexpected errors, strings and undefined log and show the fixed theme sentence', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  for (const cause of [new Error('Private details'), 'thrown text', undefined]) {
    log.mockClear();
    expect(themeFailure(cause)).toBe('The theme action failed. Reload the page and try again.');
    expect(log.mock.calls).toEqual([['The theme action failed.', cause]]);
  }
});
