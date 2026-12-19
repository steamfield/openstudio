/** Verifies messages for known library refusals. */
import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import {
  ChartNotFoundError,
  ForbiddenError,
  SignedOutError,
  StaleWriteError,
  StoreFolderChangedError,
  StoreFullError,
  StoreStoppedError,
  StoreUnavailableError,
} from '@openstudio/library/errors';
import type { StoreLocation } from '@openstudio/library/location';
import { ProjectError } from '@openstudio/library/projects';
import { expect, it } from 'vitest';
import { ChartLockedError } from './library-actions';
import { libraryFailureDetail } from './library-failure';

// Disk-full folder errors cannot be induced through the real local harness. Keep the
// error-to-copy mapping here; browser full-store coverage uses failChartWrites.
it.each([
  {
    location: { kind: 'browser' },
    full: 'This browser is out of space; download a project or delete charts.',
    conflict: 'This chart changed in another tab. Refresh the list and try again.',
    missing: 'This chart is no longer in this browser. Refresh the list.',
    stopped: 'Chart storage is not working. Reload the page and try again.',
  },
  {
    location: { kind: 'folder', path: '/Users/a/OpenStudio' },
    full: 'This computer is out of disk space; download a project or delete charts.',
    conflict: 'This chart changed outside this tab. Refresh the list and try again.',
    missing: 'This chart is no longer in the folder. Refresh the list.',
    stopped: 'OpenStudio on this computer stopped. Start it again, then try again.',
  },
] satisfies {
  location: StoreLocation;
  full: string;
  conflict: string;
  missing: string;
  stopped: string;
}[])(
  'library failures use location words and preserve other next steps ($location.kind)',
  ({ location, full, conflict, missing, stopped }) => {
    expect(
      [
        new StoreFullError('raw full'),
        new StaleWriteError('raw stale', null),
        new ChartNotFoundError('missing'),
        new StoreStoppedError('raw stopped'),
        new StoreUnavailableError('raw unavailable'),
        new StoreFolderChangedError(),
        new ChartLockedError('This chart is open in another tab. Close it there first.'),
        new ProjectError('Enter a project name.'),
        new ProjectFormatError('Choose a supported project.'),
        new ImportRefusedError('Choose a smaller project.'),
        new Error('private error'),
        null,
        '',
        42,
        {},
      ].map((cause) => libraryFailureDetail(cause, location)),
    ).toEqual([
      full,
      conflict,
      missing,
      stopped,
      location.kind === 'folder'
        ? 'OpenStudio could not complete the request. Try again, or reload the page.'
        : 'Chart storage is not working. Reload the page and try again.',
      'OpenStudio is now serving another folder. Reload the page.',
      'This chart is open in another tab. Close it there first.',
      'Enter a project name.',
      'Choose a supported project.',
      'Choose a smaller project.',
      ...Array(5).fill('Reload the page and try again.'),
    ]);
  },
);

it('server failures preserve signed-out and forbidden messages and name the stopped host', () => {
  const location = { kind: 'server', host: 'studio.example.org' } as const;
  expect(
    [
      new SignedOutError('Signed out. Sign in again to save.'),
      new StoreStoppedError('raw stopped'),
      new ForbiddenError('Only admins can do this.'),
    ].map((error) => libraryFailureDetail(error, location)),
  ).toEqual([
    'Signed out. Sign in again to save.',
    'studio.example.org is not answering. Try again in a moment.',
    'Only admins can do this.',
  ]);
});
