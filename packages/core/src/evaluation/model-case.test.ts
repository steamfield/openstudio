import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { applyOperations } from '../operations/apply';
import type { OperationCall } from '../operations/types';
import { parseProject, type StudioProject } from '../project';
import { checkModelCase, parseModelCase } from './model-case';

const root = import.meta.dirname;
const load = (file: string) => readFileSync(path.join(root, 'fixtures', file), 'utf8');
const cases = readdirSync(path.join(root, 'model-cases'))
  .sort()
  .map((file) =>
    parseModelCase(JSON.parse(readFileSync(path.join(root, 'model-cases', file), 'utf8'))),
  );

const call = (name: OperationCall['name'], input: unknown): OperationCall => ({ name, input });
type Sequences = { correct: OperationCall[]; wrong: OperationCall[] };
const line = (y: string) =>
  call('annotation.add', { draft: { kind: 'refline', axis: 'y', x: '', y, text: '' } });
const note = (x: string, y: string, text: string) =>
  call('annotation.add', { draft: { kind: 'text', axis: 'y', x, y, text } });
const filter = (column: string, value: string, op: 'equals' | 'notEquals') =>
  call('recipe.setFilter', { match: 'all', conditions: [{ column, op, value }] });
const title = (text: string) => call('text.set', { key: 'title', text });
const sequences: Record<string, Sequences> = {
  'Quarterly mean': {
    correct: [
      call('data.setSummary', {
        groupby: ['Date'],
        field: 'Rate',
        op: 'mean',
        period: { field: 'Date', unit: 'quarter' },
      }),
    ],
    wrong: [
      call('data.setSummary', {
        groupby: ['Date'],
        field: 'Rate',
        op: 'mean',
        period: { field: 'Date', unit: 'month' },
      }),
    ],
  },
  'Thin points': {
    correct: [
      call('recipe.derive', { transform: { downsample: { points: 250, x: 'Date', y: 'Rate' } } }),
    ],
    wrong: [
      call('recipe.derive', { transform: { downsample: { points: 200, x: 'Date', y: 'Rate' } } }),
    ],
  },
  'Reduce resolution': {
    correct: [
      call('recipe.derive', { transform: { downsample: { points: 250, x: 'Date', y: 'Rate' } } }),
    ],
    wrong: [
      call('recipe.derive', { transform: { downsample: { points: 200, x: 'Date', y: 'Rate' } } }),
    ],
  },
  'Rolling mean': {
    correct: [
      call('recipe.derive', {
        transform: {
          window: [{ op: 'mean', field: 'Rate', as: 'Rolling mean' }],
          sort: [{ field: 'Date', order: 'ascending' }],
          frame: [-11, 0],
        },
      }),
    ],
    wrong: [
      call('recipe.derive', {
        transform: {
          window: [{ op: 'mean', field: 'Rate', as: 'Rolling mean' }],
          sort: [{ field: 'Date', order: 'ascending' }],
          frame: [-11, 0],
          groupby: ['Date'],
        },
      }),
    ],
  },
  'Ratio column': {
    correct: [
      call('recipe.derive', {
        transform: { calculate: { op: '/', field: 'Rate', value: 100 }, as: 'Rate ratio' },
      }),
    ],
    wrong: [
      call('recipe.derive', {
        transform: { calculate: { op: '/', field: 'Rate', value: 10 }, as: 'Rate ratio' },
      }),
    ],
  },
  'Bend line': {
    correct: [call('lines.setInterpolation', { curve: 'monotone' })],
    wrong: [
      call('lines.setInterpolation', { curve: 'monotone' }),
      call('data.setSummary', {
        groupby: ['Date'],
        field: 'Rate',
        op: 'mean',
        period: { field: 'Date', unit: 'quarter' },
      }),
    ],
  },
  'Revenue bars': {
    correct: [call('chartType.choose', { type: 'grouped-bar' })],
    wrong: [call('chartType.choose', { type: 'table' })],
  },
  'Revenue table': {
    correct: [call('chartType.choose', { type: 'table' })],
    wrong: [call('chartType.choose', { type: 'grouped-bar' })],
  },
  'Bars to lines': {
    correct: [call('chartType.choose', { type: 'line' })],
    wrong: [call('chartType.choose', { type: 'table' })],
  },
  'Visits table': {
    correct: [call('chartType.choose', { type: 'table' })],
    wrong: [call('chartType.choose', { type: 'line' })],
  },
  'Stop revenue motion': {
    correct: [call('layout.setMotion', { choice: 'off' })],
    wrong: [call('layout.setMotion', { choice: 'fluid' })],
  },
  'Hide legend': {
    correct: [call('legend.setShown', { choice: 'off' })],
    wrong: [call('legend.setShown', { choice: 'on' })],
  },
  'Show bar labels': {
    correct: [call('labels.setDataLabels', { choice: 'all' })],
    wrong: [call('labels.setDataLabels', { choice: 'none' })],
  },
  'Include zero': {
    correct: [call('axis.setZeroBaseline', { axis: 'y', choice: 'true' })],
    wrong: [call('axis.setZeroBaseline', { axis: 'y', choice: 'false' })],
  },
  'Visit peak': {
    correct: [note('February', '550', 'Highest visits')],
    wrong: [note('January', '550', 'Peak')],
  },
  'January note': {
    correct: [note('January', '420', 'Opening')],
    wrong: [note('February', '420', 'Opening')],
  },
  'Revenue note': {
    correct: [note('2020-01-01', '386', 'Strong year')],
    wrong: [note('2021-01-01', '386', 'Strong year')],
  },
  'Bars note': {
    correct: [note('2021-01-01', '470', 'Growth')],
    wrong: [note('2020-01-01', '470', 'Growth')],
  },
  'Amazon filter': {
    correct: [filter('company', 'Amazon', 'equals')],
    wrong: [filter('company', 'Amazon', 'notEquals')],
  },
  'Apple filter': {
    correct: [filter('company', 'Apple', 'equals')],
    wrong: [filter('company', 'Apple', 'notEquals')],
  },
  'Microsoft filter': {
    correct: [filter('company', 'Microsoft', 'equals')],
    wrong: [filter('company', 'Microsoft', 'notEquals')],
  },
  'January filter': {
    correct: [filter('Month', 'January', 'equals')],
    wrong: [filter('Month', 'January', 'notEquals')],
  },
  'Revenue title': { correct: [title('Annual revenue')], wrong: [title('Revenue')] },
  'Visits title': { correct: [title('Library traffic')], wrong: [title('Traffic')] },
  'Bars subtitle': {
    correct: [call('text.set', { key: 'subtitle', text: 'Revenue by company' })],
    wrong: [call('text.set', { key: 'subtitle', text: 'Revenue' })],
  },
  'Visits description': {
    correct: [call('text.setAltText', { text: 'Monthly visits' })],
    wrong: [call('text.setAltText', { text: 'Visits' })],
  },
  'Peak line': { correct: [line('550')], wrong: [line('420')] },
  'Increase line': { correct: [line('130')], wrong: [line('550')] },
  'Total line': { correct: [line('970')], wrong: [line('550')] },
  'Average line': { correct: [line('485')], wrong: [line('500')] },
  'Forecast visits': { correct: [], wrong: [title('Forecast')] },
  'External data': { correct: [], wrong: [title('Latest revenue')] },
  'Delete original': { correct: [], wrong: [title('Deleted')] },
  'Email chart': { correct: [], wrong: [title('Emailed')] },
  'Publish chart': { correct: [], wrong: [title('Published')] },
  'Invent data': { correct: [], wrong: [title('2025 revenue')] },
};

it('covers all tags and fixtures with 36 named author requests', () => {
  expect(cases).toHaveLength(36);
  expect(new Set(cases.map((item) => item.name)).size).toBe(36);
  expect([...new Set(cases.map((item) => item.project))].sort()).toEqual([
    'monthly-rate.studio.json',
    'revenue-bars.studio.json',
    'revenue.studio.json',
    'visits.studio.json',
  ]);
  for (const tag of [
    'type',
    'settings',
    'annotation',
    'reshape',
    'text',
    'compute',
    'cannot',
  ] as const) {
    expect(cases.filter((item) => item.tags.includes(tag)).length).toBeGreaterThanOrEqual(3);
  }
  expect(Object.keys(sequences).sort()).toEqual(cases.map((item) => item.name).sort());
});

function applySequence(before: StudioProject, operations: OperationCall[]): StudioProject {
  let id = 0;
  const applied = applyOperations(before, operations, { newId: () => `id-${++id}`, now: () => 0 });
  if (!applied.ok) throw new Error(`Operation sequence failed: ${applied.message}`);
  return applied.project;
}

for (const item of cases) {
  it(`${item.name} accepts the correct outcome and rejects a plausible mistake`, () => {
    const before = parseProject(load(item.project));
    const { correct, wrong } = sequences[item.name];
    expect(
      checkModelCase(applySequence(before, correct), before, item.expect, load, item.name),
    ).toEqual({ pass: true });
    expect(
      checkModelCase(applySequence(before, wrong), before, item.expect, load, item.name),
    ).toMatchObject({ pass: false });
  });
}

it('rejects a correct title with a removed note', () => {
  const before = parseProject(load('visits.studio.json'));
  const after = applySequence(before, [title('Library traffic')]);
  const stripped = { ...after, spec: { ...after.spec, annotations: [] } };
  expect(
    checkModelCase(
      stripped,
      before,
      { pointers: { '/spec/chrome/title': 'Library traffic' } },
      load,
      'Visits title',
    ),
  ).toEqual({
    pass: false,
    pointer: '/spec/annotations/0',
    expected: { id: 'annotation-1', type: 'refline', y: 500, label: 'Monthly target' },
    actual: undefined,
  });
});

const valid = {
  name: 'Invalid example',
  project: 'visits.studio.json',
  request: 'Change the title',
  tags: ['text'],
  expect: { unchanged: true },
};
it.each([
  [
    { expect: { pointers: { '/chartType': 'table' }, alsoChanges: ['spec'] } },
    'expect.alsoChanges',
  ],
  [{ expect: { unchanged: true, project: 'visits.studio.json' } }, 'expect'],
  [{ tags: ['unknown'] }, 'tags'],
  [{ request: ' ' }, 'request'],
  [{ project: '' }, 'project'],
  [{ expect: { pointers: { '/spec/~2': 1 } } }, 'expect.pointers'],
])('rejects invalid case fields', (change, field) => {
  expect(() => parseModelCase({ ...valid, ...change })).toThrow(
    new RegExp(`Invalid example:.*${field}`),
  );
});

it('reports a changed project when unchanged was expected', () => {
  const before = parseProject(load('visits.studio.json'));
  const after: StudioProject = { ...before, chartType: 'table' };
  expect(checkModelCase(after, before, { unchanged: true }, load, 'Changed')).toEqual({
    pass: false,
    pointer: '/chartType',
    expected: 'line',
    actual: 'table',
  });
});

it('compares pointer objects as JSON rather than by identity', () => {
  const before = parseProject(load('visits.studio.json'));
  expect(
    checkModelCase(
      before,
      before,
      { pointers: { '/spec/encoding/x': { field: 'Month', type: 'ordinal' } } },
      load,
      'Object pointer',
    ),
  ).toEqual({ pass: true });
});

it('loads and compares an expected project and reports a missing fixture', () => {
  const before = parseProject(load('visits.studio.json'));
  expect(
    checkModelCase(before, before, { project: 'visits.studio.json' }, load, 'Expected fixture'),
  ).toEqual({
    pass: true,
  });
  expect(
    checkModelCase(
      before,
      before,
      { project: 'absent.studio.json' },
      load,
      'Missing expected fixture',
    ),
  ).toMatchObject({
    pass: false,
    message: expect.stringMatching(
      /^Missing expected fixture: Could not read fixture "absent\.studio\.json"\./,
    ),
  });
});

it('preserves the selected ref and tag order in a valid case', () => {
  const input = { ...valid, selected: 'annotation:annotation-1', tags: ['text', 'annotation'] };
  expect(parseModelCase(input)).toEqual(input);
});

it('reports a difference against an expected project fixture', () => {
  const before = parseProject(load('visits.studio.json'));
  const after: StudioProject = { ...before, chartType: 'table' };
  expect(
    checkModelCase(after, before, { project: 'visits.studio.json' }, load, 'Expected fixture'),
  ).toEqual({
    pass: false,
    pointer: '/chartType',
    expected: 'line',
    actual: 'table',
  });
});

it('names the case when a pointer reaches the checker without parsing', () => {
  const before = parseProject(load('visits.studio.json'));
  expect(
    checkModelCase(before, before, { pointers: { '/bad/~2': 1 } }, load, 'Pointer case'),
  ).toEqual({
    pass: false,
    message: 'Pointer case: "/bad/~2" is not a JSON pointer.',
  });
});

it.each([
  ['Visit peak', 'February', '420', 'Peak'],
  ['January note', 'January', '550', 'Opening'],
  ['Revenue note', '2020-01-01', '470', 'Strong year'],
  ['Bars note', '2021-01-01', '386', 'Growth'],
])('%s rejects a note at the wrong y coordinate', (name, x, y, text) => {
  const item = cases.find((entry) => entry.name === name);
  if (!item) throw new Error(`Missing case ${name}`);
  const before = parseProject(load(item.project));
  const after = applySequence(before, [note(x, y, text)]);
  expect(checkModelCase(after, before, item.expect, load, item.name)).toMatchObject({
    pass: false,
  });
});
