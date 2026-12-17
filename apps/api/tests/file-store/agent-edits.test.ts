import { expect, test } from 'bun:test';
import { operations } from '@openstudio/core/operations/registry';
import type { OperationName } from '@openstudio/core/operations/types';
import {
  AgentEdits,
  describeChange,
  MAX_CHANGES,
  MAX_CHARTS,
  MORE_CHANGES,
  reportedClient,
  UNKNOWN_CHANGE,
  UNKNOWN_CLIENT,
} from '../../src/file-store/agent-edits';

test('an empty origin leaves the last actual agent edit in place', () => {
  const edits = new AgentEdits();
  edits.record('a', 2, { by: 'Cursor', changes: [{ operation: 'annotation.add' }] });
  edits.record('a', 3, { by: 'Cursor', changes: [] });
  expect(edits.get('a')).toEqual({
    revision: 2,
    client: 'Cursor',
    changes: ['Added an annotation'],
  });
});

test('every registered operation has its own fixed description', () => {
  const missing = Object.keys(operations).filter(
    (operation) => describeChange({ operation: operation as OperationName }) === UNKNOWN_CHANGE,
  );
  expect(missing).toEqual([]);
});

test('chart text edits name the chrome part, and any other reference says chart text', () => {
  const refs = [
    'chrome:title',
    'chrome:subtitle',
    'chrome:source',
    'chrome:byline',
    'chrome:footer',
    'chrome:constructor',
    'chrome:',
    'axis:y',
    undefined,
  ];
  expect(refs.map((ref) => describeChange({ operation: 'text.set', ref }))).toEqual([
    'Edited the title',
    'Edited the subtitle',
    'Edited the source',
    'Edited the byline',
    'Edited the notes',
    'Edited chart text',
    'Edited chart text',
    'Edited chart text',
    'Edited chart text',
  ]);
});

test('an operation the server does not know reads as a general change', () => {
  expect(
    ['future.op', 'toString.call', '__proto__.x'].map((operation) =>
      describeChange({ operation: operation as OperationName, ref: 'column:Salary' }),
    ),
  ).toEqual([UNKNOWN_CHANGE, UNKNOWN_CHANGE, UNKNOWN_CHANGE]);
});

test('a reported client keeps plain name characters, at most 40 of them', () => {
  expect(
    [
      'Claude Code',
      'Cursor (1.2.3)',
      'evil\n<script>alert(1)</script>',
      '\u0000‮  ',
      'x'.repeat(60),
      'Ｃｌａｕｄｅ',
    ].map(reportedClient),
  ).toEqual([
    'Claude Code',
    'Cursor (1.2.3)',
    'evil script alert(1) script',
    UNKNOWN_CLIENT,
    'x'.repeat(40),
    'Claude',
  ]);
});

test('a batch keeps its first descriptions in order and ends a long one with a fixed line', () => {
  const edits = new AgentEdits();
  const change = { operation: 'axis.setTitle' as const, label: 'Set the title to “Pay”' };
  edits.record('chart-1', 3, { by: 'Agent', changes: Array(MAX_CHANGES + 5).fill(change) });
  edits.record('chart-2', 4, { by: 'Agent', changes: Array(MAX_CHANGES).fill(change) });
  expect([edits.get('chart-1'), edits.get('chart-2')]).toEqual([
    {
      revision: 3,
      client: 'Agent',
      changes: [...Array(MAX_CHANGES).fill('Edited an axis title'), MORE_CHANGES],
    },
    { revision: 4, client: 'Agent', changes: Array(MAX_CHANGES).fill('Edited an axis title') },
  ]);
});

test('past the chart limit the least recently written chart is forgotten', () => {
  const edits = new AgentEdits();
  const origin = { by: 'Agent', changes: [{ operation: 'theme.apply' as const }] };
  for (let n = 1; n <= MAX_CHARTS; n++) edits.record(`chart-${n}`, 1, origin);
  // Writing chart-1 again makes chart-2 the oldest.
  edits.record('chart-1', 2, origin);
  edits.record('chart-new', 1, origin);
  expect([
    edits.get('chart-1')?.revision,
    edits.get('chart-2'),
    edits.get('chart-3')?.revision,
  ]).toEqual([2, null, 1]);
  expect(edits.get('chart-new')).toEqual({
    revision: 1,
    client: 'Agent',
    changes: ['Applied a theme'],
  });
});
