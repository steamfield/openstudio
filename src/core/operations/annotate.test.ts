import type { Annotation, ChartSpec, EditTransaction } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { rates, ratesTable } from '../../test/fixtures/phase-3-projects';
import { refineProject } from '../../test/fixtures/refine-projects';
import { newProject, updateSpec } from '../project';
import { type AnnotationDraft, altTextOf } from './annotate';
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
  it('sets alt text and removes the legacy description', () => {
    const start = newProject({ ...rates, description: 'Old', a11y: { table: false } });
    expectEdit(
      start,
      { name: 'text.setAltText', input: { text: 'Sales over time' } },
      updateSpec(start, { ...rates, a11y: { table: false, description: 'Sales over time' } }),
      'Set the alt text',
    );
  });
  it('clears both descriptions and removes an emptied a11y object', () => {
    const start = newProject({ ...rates, description: 'Old', a11y: { description: 'Authored' } });
    expectEdit(
      start,
      { name: 'text.setAltText', input: { text: '' } },
      updateSpec(start, rates),
      'Use automatic alt text',
    );
  });
  it('refuses alt text for a table', () => {
    expect(run(newProject(ratesTable), 'text.setAltText', { text: 'Alt' })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Alt text applies to charts. Tables and maps describe themselves.',
    });
  });
  it('reads authored a11y before the legacy description', () => {
    expect(altTextOf({ ...rates, description: 'Old', a11y: { description: 'New' } })).toBe('New');
    expect(altTextOf({ ...rates, description: 'Old' })).toBe('Old');
    expect(altTextOf(ratesTable)).toBe('');
  });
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
        annotations: [
          { id: 'phase-3-id', type: 'refline', y: 300, label: 'Target', style: 'dashed' },
        ],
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

it('refuses a range on a pie without numeric or date axes', () => {
  expect(
    run(refineProject('pie'), 'annotation.add', {
      draft: { kind: 'range', axis: 'x', x: '', y: '', start: '1', end: '2', text: 'Range' },
    }),
  ).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Range and Line need an axis of numbers or dates. Text notes still work.',
  });
});
