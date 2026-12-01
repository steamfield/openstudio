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
const sequences: Record<string, OperationCall[]> = {
  'Revenue bars': [call('chartType.choose', { type: 'grouped-bar' })],
  'Revenue table': [call('chartType.choose', { type: 'table' })],
  'Bars to lines': [call('chartType.choose', { type: 'line' })],
  'Stop revenue motion': [call('layout.setMotion', { choice: 'off' })],
  'Gentle visits motion': [call('layout.setMotion', { choice: 'subtle' })],
  'Fluid bars motion': [call('layout.setMotion', { choice: 'fluid' })],
  'Standard visits motion': [call('layout.setMotion', { choice: 'default' })],
  'Visit peak': [
    call('annotation.add', {
      draft: { kind: 'text', axis: 'y', x: 'February', y: '550', text: 'Peak' },
    }),
  ],
  'January note': [
    call('annotation.add', {
      draft: { kind: 'text', axis: 'y', x: 'January', y: '420', text: 'Opening' },
    }),
  ],
  'Revenue note': [
    call('annotation.add', {
      draft: { kind: 'text', axis: 'y', x: '2020-01-01', y: '386', text: 'Strong year' },
    }),
  ],
  'Bars note': [
    call('annotation.add', {
      draft: { kind: 'text', axis: 'y', x: '2021-01-01', y: '470', text: 'Growth' },
    }),
  ],
  'Amazon filter': [call('data.setFilter', { column: 'company', value: 'Amazon' })],
  'Apple filter': [call('data.setFilter', { column: 'company', value: 'Apple' })],
  'Microsoft filter': [call('data.setFilter', { column: 'company', value: 'Microsoft' })],
  'January filter': [call('data.setFilter', { column: 'Month', value: 'January' })],
  'Revenue title': [call('text.set', { key: 'title', text: 'Annual revenue' })],
  'Visits title': [call('text.set', { key: 'title', text: 'Library traffic' })],
  'Bars subtitle': [call('text.set', { key: 'subtitle', text: 'Revenue by company' })],
  'Visits description': [call('text.setAltText', { text: 'Monthly visits' })],
  'Peak in title': [call('text.set', { key: 'title', text: 'Peak visits: 550' })],
  'Difference in title': [call('text.set', { key: 'title', text: 'Visits increased by 130' })],
  'Total in title': [call('text.set', { key: 'title', text: 'Total visits: 970' })],
  'Average in title': [call('text.set', { key: 'title', text: 'Average visits: 485' })],
  'Visits table': [call('chartType.choose', { type: 'table' })],
};

it('covers all tags and fixtures with 30 named author requests', () => {
  expect(cases).toHaveLength(30);
  expect(new Set(cases.map((item) => item.name)).size).toBe(30);
  expect([...new Set(cases.map((item) => item.project))].sort()).toEqual([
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
  expect(Object.keys(sequences).sort()).toEqual(
    cases
      .filter((item) => 'pointers' in item.expect)
      .map((item) => item.name)
      .sort(),
  );
});

for (const item of cases) {
  it(`${item.name} has a reachable expectation`, () => {
    const before = parseProject(load(item.project));
    let id = 0;
    const applied = applyOperations(before, sequences[item.name] ?? [], {
      newId: () => `id-${++id}`,
      now: () => 0,
    });
    expect(applied).toHaveProperty('ok', true);
    if (applied.ok)
      expect(checkModelCase(applied.project, before, item.expect, load)).toEqual({ pass: true });
  });
}

const valid = {
  name: 'Invalid example',
  project: 'visits.studio.json',
  request: 'Change the title',
  tags: ['text'],
  expect: { unchanged: true },
};
it.each([
  [{ expect: { unchanged: true, project: 'visits.studio.json' } }, 'expect'],
  [{ tags: ['unknown'] }, 'tags'],
  [{ request: ' ' }, 'request'],
  [{ project: '' }, 'project'],
])('rejects invalid case fields', (change, field) => {
  expect(() => parseModelCase({ ...valid, ...change })).toThrow(
    new RegExp(`Invalid example:.*${field}`),
  );
});

it('reports a changed project when unchanged was expected', () => {
  const before = parseProject(load('visits.studio.json'));
  const after: StudioProject = { ...before, chartType: 'table' };
  expect(checkModelCase(after, before, { unchanged: true }, load)).toEqual({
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
    ),
  ).toEqual({ pass: true });
});

it('loads and compares an expected project and reports a missing fixture', () => {
  const before = parseProject(load('visits.studio.json'));
  expect(checkModelCase(before, before, { project: 'visits.studio.json' }, load)).toEqual({
    pass: true,
  });
  expect(
    checkModelCase(before, before, { project: 'absent.studio.json' }, () => {
      throw new Error('Missing fixture');
    }),
  ).toEqual({
    pass: false,
    message: 'Could not read fixture "absent.studio.json". Missing fixture',
  });
});

it('preserves the selected ref and tag order in a valid case', () => {
  const input = { ...valid, selected: 'annotation:annotation-1', tags: ['text', 'annotation'] };
  expect(parseModelCase(input)).toEqual(input);
});

it('reports a difference against an expected project fixture', () => {
  const before = parseProject(load('visits.studio.json'));
  const after: StudioProject = { ...before, chartType: 'table' };
  expect(checkModelCase(after, before, { project: 'visits.studio.json' }, load)).toEqual({
    pass: false,
    pointer: '/chartType',
    expected: 'line',
    actual: 'table',
  });
});
