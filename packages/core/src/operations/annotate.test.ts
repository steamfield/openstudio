import type { Annotation, ChartSpec, EditTransaction } from '@opendata-ai/openchart-core';
import { describe, expect, it, test } from 'vitest';
import { expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { rates } from '../../test/fixtures/phase-3-projects';
import { refineProject } from '../../test/fixtures/refine-projects';
import { branchBar } from '../../test/generate/branch-visits';
import { canvasEditCall } from '../canvas-edit';
import { elementFromEdit } from '../edit';
import { newProject, updateSpec } from '../project';
import { chartOf } from '../spec-kind';
import type { AnnotationDraft } from './annotate';
import type { OperationName } from './types';

const draft: AnnotationDraft = { kind: 'text', axis: 'y', x: '2024-01-01', y: '0.3', text: 'Peak' };
const peak: Annotation = {
  id: 'peak',
  type: 'text',
  x: '2024-01-01',
  y: 0.3,
  text: 'Peak',
};
const previous: Annotation = { ...peak, id: 'earlier', text: 'Earlier' };
const annotated: ChartSpec = { ...rates, annotations: [previous, peak] };
const project = newProject(annotated);

describe('Annotate operations', () => {
  it('sets the subtitle while preserving its authored style', () => {
    const subtitle = { text: 'Old', style: { color: '#0f766e' } };
    const spec = { ...rates, chrome: { ...rates.chrome, subtitle } };
    const start = newProject(spec);
    const text = 'The latest estimates';
    expectEdit(
      start,
      { name: 'text.set', input: { key: 'subtitle', text } },
      updateSpec(start, { ...spec, chrome: { ...spec.chrome, subtitle: { ...subtitle, text } } }),
      'Set the description to “The latest estimates”',
    );
  });

  it('clears the byline', () => {
    expectEdit(
      project,
      { name: 'text.set', input: { key: 'byline', text: '' } },
      updateSpec(project, { ...annotated, chrome: { ...annotated.chrome, byline: '' } }),
      'Clear the byline',
    );
  });

  it('adds a note with an allocated id and retains existing notes', () => {
    const start = newProject({ ...rates, annotations: [previous] });
    expectEdit(
      start,
      { name: 'annotation.add', input: { draft } },
      updateSpec(start, {
        ...rates,
        annotations: [previous, { ...peak, id: 'phase-3-id' }],
      }),
      'Add the note “Peak”',
    );
  });

  it.each([
    ['', 'Enter an anchor value.'],
    ['lots', 'Use a numeric anchor on a numeric axis.'],
  ])('refuses the note with numeric anchor %j', (y, message) => {
    expect(run(project, 'annotation.add', { draft: { ...draft, y } })).toMatchObject({
      ok: false,
      reason: 'refused',
      message,
    });
  });

  it('removes the note by its id after another note', () => {
    expectEdit(
      project,
      { name: 'annotation.remove', input: { ref: 'annotation:peak' } },
      updateSpec(project, { ...annotated, annotations: [previous] }),
      'Remove the note “Peak”',
    );
  });
});

const move: EditTransaction = {
  ops: [{ op: 'set', path: '/annotations/1/y', value: 0.4, expect: { id: 'peak', text: 'Peak' } }],
};
const title: EditTransaction = {
  ops: [{ op: 'set', path: '/chrome/title', value: 'Trends by year' }],
};

describe('canvas transactions', () => {
  it.each([
    [{ type: 'range', x1: '2020-01-01', x2: '2021-01-01', label: '' }, 'Add the range'],
    [
      { type: 'range', x1: '2020-01-01', x2: '2021-01-01', label: 'Period' },
      'Add the range “Period”',
    ],
    [{ type: 'refline', y: 5 }, 'Add a line at 5'],
    [{ type: 'refline', x: '2021-03-01' }, 'Add a line at 2021-03-01'],
    [{ type: 'text', x: '2020-01-01', y: 5, text: 'Peak' }, 'Add the note “Peak”'],
  ] as const)('labels a canvas append %j', (note, label) => {
    const start = newProject(rates);
    expectEdit(
      start,
      {
        name: 'canvas.edit',
        input: {
          target: 'annotation:placed',
          transaction: { ops: [{ op: 'add', path: '/annotations/-', value: note }] },
        },
      },
      updateSpec(start, { ...rates, annotations: [{ ...note, id: 'placed' }] }),
      label,
    );
  });
  it.each<[string, EditTransaction, ChartSpec, string]>([
    [
      'annotation:peak',
      move,
      { ...annotated, annotations: [previous, { ...peak, y: 0.4 }] },
      'Move the note “Peak”',
    ],
    [
      'chrome:title',
      title,
      { ...annotated, chrome: { ...annotated.chrome, title: 'Trends by year' } },
      'Edit the title',
    ],
  ])('%s applies the authored edit transaction', (target, transaction, next, label) => {
    expectEdit(
      project,
      { name: 'canvas.edit', input: { target, transaction } },
      updateSpec(project, next),
      label,
    );
  });

  it('moves only the compact callout and keeps its own undo label', () => {
    const small = { ...peak, id: 'small', text: 'Short' };
    const chart: ChartSpec = { ...annotated, overrides: { compact: { annotations: [small] } } };
    const path = '/overrides/compact/annotations/0';
    const guard = { id: 'small', type: 'text', text: 'Short' };
    const offset = { dx: 18, dy: 30 };
    const transaction: EditTransaction = {
      ops: [
        { op: 'set', path: `${path}/anchor`, value: 'right', expect: guard },
        { op: 'set', path: `${path}/offset`, value: offset, expect: guard },
        { op: 'set', path: `${path}/responsive`, value: false, expect: guard },
      ],
    };
    const element = elementFromEdit(chart, transaction.ops[0]);
    if (!element) throw new Error('Missing compact element');
    const edit = canvasEditCall(chart, element, transaction, () => 'unused');
    if (!edit) throw new Error('Missing compact edit');
    const moved = { ...small, anchor: 'right' as const, offset, responsive: false };
    expectEdit(
      newProject(chart),
      edit.call,
      newProject({
        ...chart,
        overrides: { compact: { annotations: [moved] } },
      }),
      'Move the note “Short”',
    );
  });

  it('converts a timestamp only when the active override makes the axis temporal', () => {
    const chart: ChartSpec = {
      ...rates,
      encoding: { ...rates.encoding, x: { field: 'Year', type: 'ordinal' } },
      overrides: { compact: { encoding: { x: { type: 'temporal' } }, annotations: [] } },
    };
    const time = Date.parse('2023-06-01');
    const transaction: EditTransaction = {
      ops: [
        {
          op: 'add',
          path: '/overrides/compact/annotations/-',
          value: { type: 'refline', x: time },
        },
      ],
    };
    const start = newProject(chart);
    expectEdit(
      start,
      { name: 'canvas.edit', input: { target: 'annotation:launch', transaction } },
      updateSpec(start, {
        ...chart,
        overrides: {
          compact: {
            encoding: { x: { type: 'temporal' } },
            annotations: [{ id: 'launch', type: 'refline', x: '2023-06-01T00:00:00.000Z' }],
          },
        },
      }),
      `Add a line at ${time}`,
    );
  });

  it('appends a note only to the active override', () => {
    const chart: ChartSpec = { ...annotated, overrides: { medium: { annotations: [] } } };
    const note = { type: 'refline', y: 0 } as const;
    const transaction: EditTransaction = {
      ops: [{ op: 'add', path: '/overrides/medium/annotations/-', value: note }],
    };
    const element = elementFromEdit(chart, transaction.ops[0]);
    if (!element) throw new Error('Missing medium element');
    const edit = canvasEditCall(chart, element, transaction, () => 'new-line');
    if (!edit) throw new Error('Missing medium edit');
    expectEdit(
      newProject(chart),
      edit.call,
      newProject({
        ...chart,
        overrides: { medium: { annotations: [{ ...note, id: 'new-line' }] } },
      }),
      'Add a line at 0',
    );
  });

  it('refuses a transaction spanning two annotation lists even with matching ids', () => {
    const start = newProject({ ...annotated, overrides: { full: { annotations: [peak] } } });
    const transaction = {
      ops: [
        { op: 'set', path: '/annotations/1/text', value: 'Base' },
        { op: 'set', path: '/overrides/full/annotations/0/text', value: 'Large' },
      ],
    };
    expect(run(start, 'canvas.edit', { target: 'annotation:peak', transaction })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'The edit must address the named part of the chart.',
    });
  });

  it('refuses a move when another note has replaced its target index', () => {
    const reordered: ChartSpec = { ...annotated, annotations: [peak, previous] };
    expect(
      run(newProject(reordered), 'canvas.edit', { target: 'annotation:peak', transaction: move }),
    ).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'Annotation id changed; discard the stale edit.',
    });
  });
});

it.each<[OperationName, unknown, string]>([
  ['text.set', { key: 'subtitle', text: false }, 'text'],
  ['annotation.add', { draft: false }, 'draft'],
  ['annotation.remove', { ref: 7 }, 'ref'],
  ['canvas.edit', { target: 'chrome:title', transaction: { ops: false } }, 'transaction'],
])('%s rejects malformed input', (name, input, field) => {
  expectBadInput(project, name, input, field);
});

describe('alt text and range notes', () => {
  it.each([
    ['x', '2020-01-01', '2021-06-01', { x1: '2020-01-01', x2: '2021-06-01' }],
    ['y', '100', '300', { y1: 100, y2: 300 }],
  ] as const)('adds a range on %s', (axis, start, end, anchors) => {
    const project = newProject(rates);
    expectEdit(
      project,
      {
        name: 'annotation.add',
        input: { draft: { kind: 'range', axis, x: '', y: '', start, end, text: 'Recession' } },
      },
      updateSpec(project, {
        ...rates,
        annotations: [{ id: 'phase-3-id', type: 'range', ...anchors, label: 'Recession' }],
      }),
      'Add the range “Recession”',
    );
  });
  it('refuses a blank range end', () => {
    expect(
      run(newProject(rates), 'annotation.add', {
        draft: {
          kind: 'range',
          axis: 'x',
          x: '',
          y: '',
          start: '2020-01-01',
          end: '',
          text: 'Range',
        },
      }),
    ).toEqual({ ok: false, reason: 'refused', message: 'Enter both ends of the range.' });
  });
  it('requires both range fields in parsed input', () => {
    expect(
      run(newProject(rates), 'annotation.add', {
        draft: { kind: 'range', axis: 'x', x: '', y: '', text: 'Range' },
      }),
    ).toEqual({ ok: false, reason: 'input', message: '“draft.start” must be text.' });
  });
  it('names a line by its trimmed anchor', () => {
    const project = newProject(rates);
    expectEdit(
      project,
      {
        name: 'annotation.add',
        input: { draft: { kind: 'refline', axis: 'y', x: '', y: ' 300 ', text: 'Target' } },
      },
      updateSpec(project, {
        ...rates,
        annotations: [{ id: 'phase-3-id', type: 'refline', y: 300, label: 'Target' }],
      }),
      'Add a line at 300',
    );
  });
  it.each([
    ['footer', '', 'Clear the notes'],
    ['byline', 'Jane Doe', 'Set the byline to “Jane Doe”'],
  ] as const)('names %s edits', (key, text, label) => {
    const start = newProject(rates);
    expectEdit(
      start,
      { name: 'text.set', input: { key, text } },
      updateSpec(start, { ...rates, chrome: { ...rates.chrome, [key]: text } }),
      label,
    );
  });
});

it.each([
  ['annotation.add', { draft: { kind: 'range', axis: 'x', start: '1', end: '2', text: 'Range' } }],
  ['annotation.add', { draft: { kind: 'text', x: 'A', y: '20', text: 'Peak' } }],
  [
    'canvas.edit',
    {
      target: 'annotation:placed',
      transaction: {
        ops: [
          {
            op: 'add',
            path: '/annotations/-',
            value: { type: 'text', x: 'A', y: 20, text: 'Peak' },
          },
        ],
      },
    },
  ],
] as const)('refuses undrawable notes on a pie through %s %j', (name, input) => {
  const project = refineProject('pie');
  const before = structuredClone(project);
  expect(run(project, name, input)).toEqual({
    ok: false,
    reason: 'refused',
    message: 'A pie has no axes for notes. Use Description instead.',
  });
  expect(project).toEqual(before);
});

test('range ends must increase on numeric and date axes', () => {
  for (const [axis, start, end] of [
    ['y', '100', '100'],
    ['y', '300', '100'],
    ['x', '2021-01-01', '2021-01-01'],
    ['x', '2022-01-01', '2021-01-01'],
  ]) {
    expect(
      run(newProject(rates), 'annotation.add', {
        draft: { kind: 'range', axis, x: '', y: '', start, end, text: '' },
      }),
    ).toMatchObject({
      ok: false,
      reason: 'input',
      message: 'The range has to end after it starts.',
    });
  }
});

test('range ends on a categorical axis keep their entered order', () => {
  const project = newProject({
    ...rates,
    encoding: { ...rates.encoding, x: { field: 'Year', type: 'ordinal' } },
  });
  const result = run(project, 'annotation.add', {
    draft: { kind: 'range', axis: 'x', x: '', y: '', start: 'Z', end: 'A', text: '' },
  });
  expect(result).toMatchObject({
    ok: true,
    project: {
      spec: { annotations: [{ id: 'phase-3-id', type: 'range', x1: 'Z', x2: 'A', label: '' }] },
    },
  });
});

describe('text, line and range drafts', () => {
  it('adds a text note without an axis at the value and category of a bar', () => {
    const project = branchBar();
    const chart = chartOf(project.spec);
    if (!chart) throw new Error('Expected a bar chart');
    expectEdit(
      project,
      {
        name: 'annotation.add',
        input: { draft: { kind: 'text', x: '8700', y: 'Central', text: '2,000 ahead of Valley' } },
      },
      updateSpec(project, {
        ...chart,
        annotations: [
          { id: 'phase-3-id', type: 'text', x: 8700, y: 'Central', text: '2,000 ahead of Valley' },
        ],
      }),
      'Add the note “2,000 ahead of Valley”',
    );
  });

  it.each([
    [
      'a line on x without the unused y',
      { kind: 'refline', axis: 'x', x: '2021-03-01', text: 'Launch' },
      { id: 'phase-3-id', type: 'refline', x: '2021-03-01', label: 'Launch' },
      'Add a line at 2021-03-01',
    ],
    [
      'a range on y without the unused anchors',
      { kind: 'range', axis: 'y', start: '100', end: '300', text: 'Band', fillPattern: 'hatch' },
      { id: 'phase-3-id', type: 'range', y1: 100, y2: 300, label: 'Band', fillPattern: 'hatch' },
      'Add the range “Band”',
    ],
  ] as const)('adds %s', (_name, draft, note, label) => {
    const project = newProject(rates);
    expectEdit(
      project,
      { name: 'annotation.add', input: { draft } },
      updateSpec(project, { ...rates, annotations: [note] }),
      label,
    );
  });

  it.each([
    [
      'a text note with a range pattern',
      { kind: 'text', x: '8700', y: 'Central', text: 'Peak', fillPattern: 'hatch' },
      '“draft.fillPattern” applies to ranges.',
    ],
    [
      'an unknown range pattern',
      { kind: 'range', axis: 'y', start: '100', end: '300', text: '', fillPattern: 'dots' },
      '“draft.fillPattern” must be one of none, hatch; received "dots".',
    ],
    [
      'a text note with an invalid axis',
      { kind: 'text', axis: 'z', x: '8700', y: 'Central', text: 'Lead' },
      '“draft.axis” must be one of x, y; received "z".',
    ],
    [
      'a text note without its y point',
      { kind: 'text', x: '8700', text: 'Lead' },
      '“draft.y” must be text.',
    ],
    [
      'a line without an axis',
      { kind: 'refline', y: '8700', text: '' },
      '“draft.axis” is missing. It must be one of x, y.',
    ],
    [
      'a line without the anchor its axis names',
      { kind: 'refline', axis: 'x', y: '8700', text: '' },
      '“draft.x” must be text.',
    ],
    [
      'a range with an invalid axis',
      { kind: 'range', axis: 'Visits', start: '1', end: '2', text: '' },
      '“draft.axis” must be one of x, y; received "Visits".',
    ],
  ] as const)('refuses %s as input', (_name, draft, message) => {
    const project = branchBar();
    expect(run(project, 'annotation.add', { draft })).toEqual({
      ok: false,
      reason: 'input',
      message,
    });
  });

  it('refuses a text note whose text is blank', () => {
    const project = branchBar();
    expect(
      run(project, 'annotation.add', {
        draft: { kind: 'text', x: '8700', y: 'Central', text: ' \n ' },
      }),
    ).toEqual({ ok: false, reason: 'refused', message: 'Enter text for the annotation.' });
  });
});
