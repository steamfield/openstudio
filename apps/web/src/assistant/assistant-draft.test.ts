/** Checks the tab storage boundary without mounting an editor. */
import { expect, it } from 'vitest';
import { changeDraft } from './assistant-draft';
import { parseDraft, storedDraft } from './draft-storage';

const scope = { chartId: 'rent', library: 'browser', owner: 'local' };
const saved = {
  version: 1,
  ...scope,
  ordinary: 'My question',
  suggestion: 'Three charts',
  sizeReview: 'Check the legend',
  review: { id: 'current', text: 'Illinois' },
};

it('rejects malformed, oversized, newer and foreign drafts without returning private text', () => {
  const other = [
    { version: 2 },
    { chartId: 'elsewhere' },
    { library: 'folder:other' },
    { owner: 'other' },
    { ordinary: [] },
    { review: { id: 42, text: 'Other' } },
    { ordinary: 'a'.repeat(20001) },
  ];
  expect(
    ['{', 'null', ...other.map((fields) => JSON.stringify({ ...saved, ...fields }))].map((raw) =>
      parseDraft(raw, scope),
    ),
  ).toEqual([null, null, ...other.map(() => null)]);
});

it('drops a missing review without discarding the other drafts', () => {
  const { review, ...rest } = saved;
  expect(parseDraft(JSON.stringify(saved), scope, 'current')).toEqual(saved);
  expect(parseDraft(JSON.stringify(saved), scope, 'replacement')).toEqual(rest);
  expect(parseDraft(JSON.stringify(saved), scope)).toEqual(rest);
});

it('emptying text releases its cohort and checks before another question', () => {
  const draft = {
    text: 'Compare states',
    cohort: { field: 'State', names: ['Illinois', 'Iowa'] },
    checks: ['Check the axis'],
  };
  expect(changeDraft(draft, 'Compare states in 2025')).toEqual({
    ...draft,
    text: 'Compare states in 2025',
  });
  expect(changeDraft(changeDraft(draft, '  '), 'Include Ohio')).toEqual({ text: 'Include Ohio' });
});

it('writes only author text and ownership even when the caller carries a result and a key', () => {
  const privateFields = { key: 'secret', result: { rows: [['Illinois', 1200]] } };
  const input = { ...saved, ...privateFields, review: { ...saved.review, ...privateFields } };
  expect(JSON.parse(storedDraft(input))).toEqual(saved);
});

it('round trips the chosen groups, trend and Publish checks without storing extra fields', () => {
  const cohort = { field: 'State', names: ['Illinois', 'Iowa'] };
  const checks = ['Write alt text'];
  const draft = { ...saved, cohort: { ...cohort, rows: [1, 2] }, trend: true as const, checks };
  const raw = storedDraft(draft);
  expect(JSON.parse(raw)).toEqual({ ...saved, cohort, trend: true, checks });
  expect(parseDraft(raw, scope, 'current')).toEqual({ ...saved, cohort, trend: true, checks });
});

it('drops damaged scope independently of valid text, groups and checks', () => {
  const cohort = { field: 'State', names: ['Illinois', 'Iowa'] };
  const checks = ['Write alt text'];
  const read = (fields: object) =>
    parseDraft(JSON.stringify({ ...saved, cohort, checks, ...fields }), scope, 'current');
  expect(read({ checks: [42] })).toEqual({ ...saved, cohort });
  expect(read({ trend: 'yes' })).toEqual({ ...saved, cohort, checks });
  // Every group can be asked for, so a trend stands without a chosen set.
  expect(read({ cohort: undefined, trend: true })).toEqual({ ...saved, trend: true, checks });
  expect(read({ checks: ['a'.repeat(20001)] })).toEqual({ ...saved, cohort });
  for (const names of [
    ['Iowa'],
    ['Iowa', 2],
    ['Iowa', ' Iowa '],
    ['Iowa', ''],
    ['Iowa', 'a'.repeat(20001)],
    Array.from({ length: 21 }, (_, i) => String(i)),
  ])
    expect(read({ cohort: { field: 'State', names } })).toEqual({ ...saved, checks });
  expect(read({ cohort: { field: '', names: cohort.names } })).toEqual({ ...saved, checks });
});
