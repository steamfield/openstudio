/** Pins the exported theme and library classifiers against every exported refusal class. */

import * as embedErrors from '@openstudio/core/embed-document';
import * as coreErrors from '@openstudio/core/errors';
import * as fontErrors from '@openstudio/core/theme/files';
import * as formatErrors from '@openstudio/core/theme/parse';
import * as storeErrors from '@openstudio/library/errors';
import type { StoreLocation } from '@openstudio/library/location';
import * as publishErrors from '@openstudio/library/publishing';
import * as themeErrors from '@openstudio/library/theme-errors';
import { expect, it, onTestFinished, vi } from 'vitest';
import { libraryFailureDetail } from '../charts/library-failure';
import { themeFailure } from '../theme-editor/theme-failure';
import { refusals } from './refusals';

const locations = [
  { kind: 'browser' },
  { kind: 'folder', path: '/charts' },
  { kind: 'server', host: 'studio.example' },
] satisfies StoreLocation[];

type Outcome =
  | 'message'
  | 'generic'
  | 'full'
  | 'unavailable'
  | 'stopped'
  | 'signedOut'
  | 'conflict'
  | 'missing'
  | 'deleted';

const outcomes = {
  ProjectFormatError: { theme: 'generic', library: 'message' },
  CellReadError: { theme: 'generic', library: 'message' },
  ImportRefusedError: { theme: 'message', library: 'message' },
  GeographyLoadError: { theme: 'generic', library: 'message' },
  PublishRefusedError: { theme: 'generic', library: 'message' },
  StaleVersionError: { theme: 'generic', library: 'message' },
  EmbedRefusedError: { theme: 'generic', library: 'message' },

  StoreFullError: { theme: 'full', library: 'full' },
  StaleWriteError: { theme: 'generic', library: 'conflict' },
  StoreUnavailableError: { theme: 'unavailable', library: 'unavailable' },
  StoreStoppedError: { theme: 'stopped', library: 'stopped' },
  SignedOutError: { theme: 'message', library: 'signedOut' },
  ForbiddenError: { theme: 'message', library: 'message' },
  StoreFolderChangedError: { theme: 'message', library: 'message' },
  ChartNotFoundError: { theme: 'generic', library: 'missing' },
  StaleThemeError: { theme: 'deleted', library: 'generic' },
  ThemeNotFoundError: { theme: 'deleted', library: 'generic' },
  ThemeNotAllowedError: { theme: 'message', library: 'generic' },
  ThemeAssetMissingError: { theme: 'message', library: 'generic' },
  FontFileError: { theme: 'message', library: 'message' },
  ThemeFormatError: { theme: 'message', library: 'message' },
} satisfies Record<keyof typeof refusals, { theme: Outcome; library: Outcome }>;

function expectedThemeWords(location: StoreLocation) {
  const server = location.kind === 'server';
  return {
    generic: 'The theme action failed. Reload the page and try again.',
    full: server
      ? 'The theme was not saved. studio.example is out of disk space.'
      : 'The theme was not saved. This browser is out of space; delete charts or themes.',
    unavailable: server
      ? 'studio.example is not answering. Try again in a moment.'
      : 'Themes cannot be saved in this browser right now. Reload the page to try again.',
    stopped: server
      ? 'studio.example is not answering. Try again in a moment.'
      : location.kind === 'folder'
        ? 'OpenStudio on this computer stopped. Start it again, then try again.'
        : 'Themes cannot be saved in this browser right now. Reload the page to try again.',
    deleted: 'This theme was already deleted.',
  };
}

function expectedLibraryWords(location: StoreLocation) {
  const server = location.kind === 'server';
  const folder = location.kind === 'folder';
  return {
    generic: 'Reload the page and try again.',
    full: server
      ? 'studio.example is out of disk space; download a project or delete charts.'
      : folder
        ? 'This computer is out of disk space; download a project or delete charts.'
        : 'This browser is out of space; download a project or delete charts.',
    unavailable:
      server || folder
        ? 'OpenStudio could not complete the request. Try again, or reload the page.'
        : 'Chart storage is not working. Reload the page and try again.',
    stopped: server
      ? 'studio.example is not answering. Try again in a moment.'
      : folder
        ? 'OpenStudio on this computer stopped. Start it again, then try again.'
        : 'Chart storage is not working. Reload the page and try again.',
    conflict: server
      ? 'This chart changed on the server. Refresh the list and try again.'
      : folder
        ? 'This chart changed outside this tab. Refresh the list and try again.'
        : 'This chart changed in another tab. Refresh the list and try again.',
    missing: server
      ? 'This chart is no longer on the server. Refresh the list.'
      : folder
        ? 'This chart is no longer in the folder. Refresh the list.'
        : 'This chart is no longer in this browser. Refresh the list.',
  };
}

it('every exported refusal class has its own named instance and classifier row', () => {
  const exports = [
    coreErrors,
    publishErrors,
    embedErrors,
    storeErrors,
    themeErrors,
    fontErrors,
    formatErrors,
  ];
  const classes = exports.flatMap((module) =>
    Object.entries(module).filter(
      ([, value]) => typeof value === 'function' && value.prototype instanceof Error,
    ),
  );
  expect(Object.keys(refusals).sort()).toEqual(classes.map(([name]) => name).sort());
  expect(Object.keys(outcomes).sort()).toEqual(Object.keys(refusals).sort());
  const instances = new Map(Object.entries(refusals));
  for (const [name, errorClass] of classes)
    expect(instances.get(name)?.constructor, name).toBe(errorClass);
});

it('theme and library failures keep their exact refusal and location words', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const instances = new Map(Object.entries(refusals));
  for (const [name, row] of Object.entries(outcomes)) {
    const cause = instances.get(name);
    if (!cause) throw new Error(`No refusal instance for ${name}.`);
    for (const location of locations) {
      log.mockClear();
      const words = {
        theme: expectedThemeWords(location),
        library: expectedLibraryWords(location),
      };
      expect(themeFailure(cause, location), `${name}, theme, ${location.kind}`).toBe(
        row.theme === 'message' ? cause.message : words.theme[row.theme],
      );
      expect(log.mock.calls, `${name}, theme log, ${location.kind}`).toEqual(
        row.theme === 'generic' ? [['The theme action failed.', cause]] : [],
      );
      log.mockClear();
      const library =
        row.library === 'signedOut'
          ? location.kind === 'browser'
            ? words.library.unavailable
            : cause.message
          : row.library === 'message'
            ? cause.message
            : words.library[row.library];
      expect(libraryFailureDetail(cause, location), `${name}, library, ${location.kind}`).toBe(
        library,
      );
      expect(log.mock.calls, `${name}, library log, ${location.kind}`).toEqual([]);
    }
  }
});
