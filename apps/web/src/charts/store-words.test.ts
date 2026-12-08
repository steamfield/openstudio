/** Verifies the complete copy for each store location. */
import type { StoreLocation } from '@openstudio/library/location';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect, it } from 'vitest';
import type { AgentChange } from './library-events';
import { conflictTitle, outsideEditLabel, personName, storeWords } from './store-words';

function allWords(location: Parameters<typeof storeWords>[0]) {
  const words = storeWords(location);
  return {
    ...words,
    folderProblems: [
      words.folderProblems([]),
      words.folderProblems(['bad name.studio.json']),
      words.folderProblems(['bad name.studio.json', 'bad_name.studio.json']),
    ],
  };
}

const notices = {
  stopped: {
    title: 'OpenStudio on this computer stopped',
    body: 'Start it again; your edits are kept in this tab.',
  },
  folderProblems: [
    {
      title: '0 files in charts were not opened',
      body: 'Rename them to letters, digits and dashes.',
      names: [],
    },
    {
      title: '1 file in charts was not opened',
      body: 'Rename it to letters, digits and dashes.',
      names: ['bad name.studio.json'],
    },
    {
      title: '2 files in charts were not opened',
      body: 'Rename them to letters, digits and dashes.',
      names: ['bad name.studio.json', 'bad_name.studio.json'],
    },
  ],
};

it('keeps every existing browser sentence and supplies the board notice splits', () => {
  expect(allWords({ kind: 'browser' })).toEqual({
    stored: 'Stored in this browser. Back up to keep them safe.',
    notSaved: 'Your changes are not saved in this browser',
    full: 'This browser is out of space',
    conflict: 'This chart was changed in another tab.',
    deleted: 'This chart was deleted in another tab.',
    saveFailed: 'This browser could not save the chart. Try again, or download the project.',
    libraryFailed: 'Chart storage is not working. Reload the page and try again.',
    libraryStopped: 'OpenStudio on this computer stopped. Start it again, then try again.',
    libraryFull: 'This browser is out of space; download a project or delete charts.',
    libraryConflict: 'This chart changed in another tab. Refresh the list and try again.',
    libraryMissing: 'This chart is no longer in this browser. Refresh the list.',
    missing: 'That chart is not in this browser.',
    recovery:
      'Download the saved chart from this browser, or start a separate chart from an example.',
    recoveryMissing: 'No saved chart is available in this browser.',
    dataPrivacy: 'Your data stays in this browser.',
    ...notices,
  });
});

it('supplies every folder sentence with the chart folder path', () => {
  const expected = {
    stored: 'Stored in /Users/a/OpenStudio/charts.',
    notSaved: "Your changes are not saved to the chart's file",
    full: 'This computer is out of disk space',
    conflict: "This chart's file was changed outside this tab.",
    deleted: "This chart's file was deleted or moved.",
    saveFailed: "OpenStudio could not write the chart's file. Try again, or download the project.",
    libraryFailed: 'OpenStudio could not complete the request. Try again, or reload the page.',
    libraryStopped: 'OpenStudio on this computer stopped. Start it again, then try again.',
    libraryFull: 'This computer is out of disk space; download a project or delete charts.',
    libraryConflict: 'This chart changed outside this tab. Refresh the list and try again.',
    libraryMissing: 'This chart is no longer in the folder. Refresh the list.',
    missing: 'That chart is not in the folder.',
    recovery:
      'Download the saved chart from the folder, or start a separate chart from an example.',
    recoveryMissing: 'No saved chart is available in the folder.',
    dataPrivacy: 'Your data stays on this computer.',
    ...notices,
  };
  expect(allWords({ kind: 'folder', path: '/Users/a/OpenStudio' })).toEqual(expected);
  expect(allWords({ kind: 'folder', path: '/Users/a/OpenStudio/' })).toEqual(expected);
});

it('supplies every server sentence with the public host', () => {
  expect(allWords({ kind: 'server', host: 'studio.example.org' })).toEqual({
    stored: 'Stored on studio.example.org.',
    notSaved: 'Your changes are not saved to studio.example.org',
    full: 'studio.example.org is out of disk space',
    conflict: 'This chart was changed by someone else.',
    deleted: 'This chart was deleted or moved on studio.example.org.',
    saveFailed:
      'OpenStudio could not save the chart to studio.example.org. Try again, or download the project.',
    libraryFailed: 'OpenStudio could not complete the request. Try again, or reload the page.',
    libraryStopped: 'studio.example.org is not answering. Try again in a moment.',
    libraryFull: 'studio.example.org is out of disk space; download a project or delete charts.',
    libraryConflict: 'This chart changed on the server. Refresh the list and try again.',
    libraryMissing: 'This chart is no longer on the server. Refresh the list.',
    missing: 'That chart is not on the server.',
    recovery:
      'Download the saved chart from the server, or start a separate chart from an example.',
    recoveryMissing: 'No saved chart is available on the server.',
    dataPrivacy: 'Your data stays on studio.example.org.',
    signedOut: {
      title: 'Signed out',
      body: 'Your edits are kept in this tab. Sign in again in a new tab, and they save here.',
      action: 'Sign in',
    },
    ...notices,
    stopped: {
      title: 'studio.example.org is not answering',
      body: 'Your edits are kept in this tab and save when it answers.',
    },
  });
});

const bea = { id: 'bea', name: 'Bea' };
const agent: AgentChange = {
  by: 'Claude Code',
  changes: [{ operation: 'chart.setTitle', label: 'Set title' }],
};

it('names the server member or a former member', () => {
  expect([personName(bea), personName({ id: 'removed', name: null })]).toEqual([
    'Bea',
    'a former member',
  ]);
});

it.each([
  [agent, bea, 'Set title (Claude Code for Bea)'],
  [agent, undefined, 'Set title (Claude Code)'],
  [undefined, bea, 'Change by Bea'],
  [undefined, undefined, 'change made outside the editor'],
  [{ by: 'Claude Code', changes: [] }, bea, 'Change by Bea'],
  [{ by: 'Claude Code', changes: [] }, undefined, 'change made outside the editor'],
])('labels an outside edit %j by %j', (change, editor, expected) => {
  expect(outsideEditLabel(change, editor)).toBe(expected);
});

const updatedAt = new Date(2026, 4, 20, 12, 34).getTime();
const editTime = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(
  updatedAt,
);

it.each<{
  location: StoreLocation;
  person?: { id: string; name: string | null };
  expected: string;
}>([
  {
    location: { kind: 'server', host: 'studio.example.org' },
    person: bea,
    expected: `Bea changed this chart at ${editTime}.`,
  },
  {
    location: { kind: 'server', host: 'studio.example.org' },
    person: { id: 'removed', name: null },
    expected: `A former member changed this chart at ${editTime}.`,
  },
  {
    location: { kind: 'server', host: 'studio.example.org' },
    expected: 'This chart was changed by someone else.',
  },
  {
    location: { kind: 'folder', path: '/charts' },
    person: bea,
    expected: "This chart's file was changed outside this tab.",
  },
  {
    location: { kind: 'browser' },
    person: bea,
    expected: 'This chart was changed in another tab.',
  },
])('describes a conflict on $location.kind with $person', ({ location, person, expected }) => {
  const current = chartFixture('conflict', {
    updatedAt,
    ...(person ? { updatedBy: person } : {}),
  }).meta;
  expect(conflictTitle(location, current)).toBe(expected);
});
