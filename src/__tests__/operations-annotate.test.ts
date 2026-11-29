import type { ChartSpec, EditTransaction } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { applyElementEdit } from '../core/edit';
import type { OperationName } from '../core/operations/types';
import { newProject, updateSpec } from '../core/project';
import { type AnnotationDraft, annotationFrom } from '../steps/visualize/annotate/annotations';
import { expectBadInput, expectEdit, run } from '../test/fixtures/operation-assertions';
import { rates } from '../test/fixtures/phase-3-projects';

const draft: AnnotationDraft = { kind: 'text', axis: 'y', x: '2024-01-01', y: '0.3', text: 'Peak' };
const peak = annotationFrom(rates, draft, 'peak');
const previous = annotationFrom(rates, { ...draft, text: 'Earlier' }, 'earlier');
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
      'Set the subtitle to “The latest estimates”',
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
        annotations: [previous, annotationFrom(rates, draft, 'phase-3-id')],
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
    ['annotation:peak', move, 'Move the note “Peak”'],
    ['chrome:title', title, 'Edit the title'],
  ])('%s applies the authored edit transaction', (target, transaction, label) => {
    expectEdit(
      project,
      { name: 'canvas.edit', input: { target, transaction } },
      updateSpec(project, applyElementEdit(annotated, transaction)),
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
