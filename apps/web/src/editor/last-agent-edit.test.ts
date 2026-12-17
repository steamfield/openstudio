/** What the editor accepts from the last agent edit route and the sentence a failed read shows. */
import {
  ChartNotFoundError,
  ForbiddenError,
  SignedOutError,
  StaleWriteError,
  StoreFolderChangedError,
  StoreStoppedError,
  StoreUnavailableError,
} from '@openstudio/library/errors';
import { describe, expect, test } from 'vitest';
import {
  CHART_GONE,
  lastAgentEditFailure,
  lastAgentEditPath,
  READ_FAILED,
  readLastAgentEdit,
} from './last-agent-edit';

const BATCH = {
  revision: 7,
  client: 'Claude Code',
  changes: ['Changed the sort order', 'Edited the subtitle', 'Added an annotation'],
};

describe('readLastAgentEdit', () => {
  test('keeps a whole batch with its changes in order', () => {
    expect(readLastAgentEdit({ edit: BATCH })).toEqual({ ok: true, edit: BATCH });
  });

  test('keeps a repeated change in the batch', () => {
    const edit = {
      revision: 1,
      client: 'Unnamed client',
      changes: ['Edited chart text', 'Edited chart text'],
    };
    expect(readLastAgentEdit({ edit })).toEqual({ ok: true, edit });
  });

  test('reads a null edit as no recent edit', () => {
    expect(readLastAgentEdit({ edit: null })).toEqual({ ok: true, edit: null });
  });

  test.each([
    ['a body that is not an object', 'edit'],
    ['a body without edit', {}],
    ['an edit that is not an object', { edit: 'Changed the sort order' }],
    ['a revision of zero', { edit: { ...BATCH, revision: 0 } }],
    ['a fractional revision', { edit: { ...BATCH, revision: 2.5 } }],
    ['a revision sent as text', { edit: { ...BATCH, revision: '7' } }],
    ['a missing client', { edit: { revision: 7, changes: BATCH.changes } }],
    ['a blank client', { edit: { ...BATCH, client: '  ' } }],
    ['a client that is not text', { edit: { ...BATCH, client: 3 } }],
    ['no changes', { edit: { ...BATCH, changes: [] } }],
    ['changes that are not a list', { edit: { ...BATCH, changes: 'Edited the subtitle' } }],
    ['a change that is not text', { edit: { ...BATCH, changes: ['Edited the subtitle', 4] } }],
    ['a blank change', { edit: { ...BATCH, changes: ['Edited the subtitle', '  '] } }],
  ])('refuses %s', (_case, body) => {
    expect(readLastAgentEdit(body)).toEqual({ ok: false });
  });
});

describe('lastAgentEditFailure', () => {
  test.each([
    ['a missing chart', new ChartNotFoundError('abc'), CHART_GONE],
    [
      'a refused member',
      new ForbiddenError('You cannot open this chart.'),
      'You cannot open this chart.',
    ],
    [
      'an ended session',
      new SignedOutError('Signed out. Sign in again to save.'),
      'Signed out. Sign in again to save.',
    ],
    [
      'a stopped server',
      new StoreStoppedError('OpenStudio on this computer stopped.'),
      'OpenStudio on this computer stopped.',
    ],
    ['a changed folder', new StoreFolderChangedError(), new StoreFolderChangedError().message],
    ['an unreadable answer', new StoreUnavailableError('raw detail'), READ_FAILED],
    ['another store refusal', new StaleWriteError('raw detail', null), READ_FAILED],
    ['an unexpected failure', new TypeError('raw detail'), READ_FAILED],
  ])('words %s', (_case, cause, sentence) => {
    expect(lastAgentEditFailure(cause)).toBe(sentence);
  });
});

test('lastAgentEditPath encodes the chart id as one path segment', () => {
  expect(lastAgentEditPath('a/b c')).toBe('/charts/a%2Fb%20c/last-agent-edit');
});
