import { prepareSequence } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { monthlyRates, springSequence } from '../../test/generate/sequence';
import { ProjectFormatError } from '../errors';
import { parseProject, serializeProject } from '../project';
import { sequenceReport } from '../sequence';
import { applyOperation } from './apply';

const context = { now: () => 0, newId: () => 'id' };
const base = monthlyRates();
const sequence = springSequence();
const project = { ...base, sequence };
it('sequence.set, sequence.edit and sequence.remove keep the base chart intact across saves', () => {
  expect(applyOperation(base, { name: 'sequence.set', input: { sequence } }, context)).toEqual({
    ok: true,
    project,
    label: 'Create sequence',
  });
  const edited = applyOperation(
    project,
    { name: 'sequence.edit', input: { stepId: 'zoom', atMs: 7500, moveFollowing: false } },
    context,
  );
  const next = springSequence();
  next.steps[2].atMs = 7500;
  expect(edited).toEqual({
    ok: true,
    project: { ...base, sequence: next },
    label: 'Move “Zoom to spring” to 7.5 s',
  });
  if (!edited.ok) throw Error(edited.message);
  const saved = serializeProject(edited.project);
  expect(JSON.parse(saved).version).toBe(4);
  const reopened = parseProject(saved);
  expect(reopened).toEqual(edited.project);
  for (const width of [320, 640]) {
    const prepared = prepareSequence(reopened.spec, reopened.sequence, { width, height: 420 });
    if (!prepared.ok) throw Error(JSON.stringify(prepared.diagnostics));
    expect(prepared.value.resolveStep('zoom')).toMatchObject({
      ok: true,
      value: {
        series: ['North'],
        domains: { y: [41.2, 58.8], x: [Date.UTC(2024, 2, 1), Date.UTC(2024, 5, 1)] },
        annotations: [{ id: 'spring' }, { id: 'low', y: 42 }],
      },
    });
  }
  const removed = applyOperation(reopened, { name: 'sequence.remove', input: {} }, context);
  expect(removed).toEqual({ ok: true, project: base, label: 'Remove sequence' });
  expect(JSON.parse(serializeProject(base)).version).toBe(2);
});
it('moves later starts only on request, refuses overlaps and never mutates the input', () => {
  const next = springSequence();
  next.steps[2].atMs = 7500;
  next.steps[3].atMs = 10500;
  expect(
    applyOperation(
      project,
      { name: 'sequence.edit', input: { stepId: 'zoom', atMs: 7500, moveFollowing: true } },
      context,
    ),
  ).toEqual({
    ok: true,
    project: { ...base, sequence: next },
    label: 'Move “Zoom to spring” and following steps to 7.5 s',
  });
  expect(
    applyOperation(
      project,
      { name: 'sequence.edit', input: { stepId: 'zoom', atMs: 5500 } },
      context,
    ),
  ).toMatchObject({ ok: false, reason: 'refused', message: expect.stringContaining('5800') });
  expect(project.sequence).toEqual(springSequence());
});
it('refuses replacement without consent and malformed companions even in older envelopes', () => {
  expect(
    applyOperation(project, { name: 'sequence.set', input: { sequence } }, context),
  ).toMatchObject({ ok: false, reason: 'refused', message: expect.stringContaining('replace') });
  for (const bad of [
    null,
    {},
    { ...sequence, version: 2 },
    { ...sequence, steps: [sequence.steps[0], sequence.steps[0]] },
  ]) {
    expect(() => parseProject(JSON.stringify({ ...base, sequence: bad }))).toThrow(
      ProjectFormatError,
    );
    expect(
      applyOperation(base, { name: 'sequence.set', input: { sequence: bad } }, context),
    ).toMatchObject({ ok: false, reason: 'input' });
  }
});

it('withholds settled values when a sequence uses a hidden field', () => {
  expect(
    sequenceReport({
      ...project,
      columns: { ...project.columns, Region: { ...project.columns?.Region, hidden: true } },
    }),
  ).toBe('Sequence details withheld because the chart uses a hidden or identity column.');
});

it('refuses hidden anchor probes before resolving matches and withholds imported detail', () => {
  for (const equal of ['row-11', 'no-such-row']) {
    const next = springSequence();
    if (!next.annotations) throw Error('Missing notes');
    next.annotations[1] = {
      id: 'low',
      type: 'text',
      text: 'April low',
      point: { and: [{ field: '_rowId', equal }] },
    };
    expect(
      applyOperation(base, { name: 'sequence.set', input: { sequence: next } }, context),
    ).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Choose visible data columns for sequence filters and point notes.',
    });
    expect(sequenceReport({ ...base, sequence: next })).toBe(
      'Sequence details withheld because the chart uses a hidden or identity column.',
    );
  }
});

it('duplicates a step with its hold, reorders by ID and deletes without closing the gap', () => {
  const copy = springSequence();
  const duplicate = { ...copy.steps[2], id: 'detail', name: 'Zoom to spring copy', atMs: 9200 };
  copy.steps.splice(3, 0, duplicate);
  copy.steps[4].atMs = 12200;
  const edit = (sequence: typeof copy, input: object) =>
    applyOperation({ ...base, sequence }, { name: 'sequence.edit', input }, context);
  expect(edit(sequence, { stepId: 'zoom', duplicateAs: 'detail' })).toEqual({
    ok: true,
    project: { ...base, sequence: copy },
    label: 'Duplicate “Zoom to spring”',
  });
  const moved = structuredClone(copy);
  const [detail] = moved.steps.splice(3, 1);
  moved.steps.splice(1, 0, detail);
  moved.steps.forEach((s, i) => {
    s.atMs = [3000, 4600, 7200, 9200, 12200][i];
  });
  expect(edit(copy, { stepId: 'detail', before: 'focus' })).toEqual({
    ok: true,
    project: { ...base, sequence: moved },
    label: 'Reorder “Zoom to spring copy”',
  });
  const remaining = structuredClone(moved);
  remaining.steps.splice(1, 1);
  expect(edit(moved, { stepId: 'detail', delete: true })).toEqual({
    ok: true,
    project: { ...base, sequence: remaining },
    label: 'Delete “Zoom to spring copy”',
  });
  expect(sequence).toEqual(springSequence());
});

it('edits one destination while preserving neighboring steps, rejects ambiguous actions', () => {
  const next = springSequence();
  next.steps[2] = { ...next.steps[2], name: 'Overview', spec: {} };
  expect(
    applyOperation(
      project,
      { name: 'sequence.edit', input: { stepId: 'zoom', name: 'Overview', spec: {} } },
      context,
    ),
  ).toEqual({ ok: true, project: { ...base, sequence: next }, label: 'Edit “Zoom to spring”' });
  for (const input of [
    { delete: true, atMs: 1 },
    { name: ' ' },
    { spec: null },
    { duplicateAs: 'zoom' },
    { before: 'missing' },
    { delete: false },
    { spec: { encoding: { z: {} } } },
  ]) {
    expect(
      applyOperation(
        project,
        { name: 'sequence.edit', input: { stepId: 'zoom', ...input } },
        context,
      ),
    ).toMatchObject({ ok: false, reason: expect.stringMatching(/^(input|refused)$/) });
  }
});

it('exposes only actually drawn notes and preserves times within one day', () => {
  const next = springSequence();
  if (!next.annotations) throw Error('Missing notes');
  next.annotations[1].responsive = 'hide';
  const zoom = next.steps[2];
  if (!zoom.spec.encoding?.x) throw Error('Missing domain');
  zoom.spec.encoding.x.scale.domain = ['2024-03-01T04:30:00Z', '2024-06-01'];
  const lines = sequenceReport({ ...base, sequence: next })
    .split('\n')
    .filter((line) => line.startsWith('zoom '));
  expect(lines).toEqual([
    'zoom 7000–8000 ms · North · 2024-03-01T04:30:00.000Z–2024-06-01 · Y 41.2–58.8 · spring, low',
    'zoom 7000–8000 ms · North · 2024-03-01T04:30:00.000Z–2024-06-01 · Y 41.2–58.8 · spring',
    String.raw`zoom · annotations[1] · Annotation \"low\" is hidden at this size. · Check the responsive annotation settings or allow more space.`,
  ]);
});
it('inserts between existing times, revises the intro, and updates only the named note', () => {
  const next = springSequence();
  const added = { id: 'between', atMs: 4200, durationMs: 0, spec: {} };
  next.steps.splice(1, 0, added);
  expect(
    applyOperation(
      project,
      {
        name: 'sequence.edit',
        input: { stepId: 'between', insert: true, atMs: 4200, durationMs: 0, spec: {} },
      },
      context,
    ),
  ).toEqual({ ok: true, project: { ...base, sequence: next }, label: 'Add “between”' });
  next.steps.splice(1, 1);
  next.intro = { style: 'fade', durationMs: 1300 };
  if (!next.annotations) throw Error('Missing notes');
  const repaired = { ...next.annotations[1], text: 'Correction' };
  next.annotations[1] = repaired;
  expect(
    applyOperation(
      project,
      {
        name: 'sequence.edit',
        input: { stepId: 'intro', style: 'fade', durationMs: 1300, annotations: [repaired] },
      },
      context,
    ),
  ).toEqual({ ok: true, project: { ...base, sequence: next }, label: 'Edit intro' });
});

it('follows a corrected observation and asks the author to check the point note', () => {
  const source = base.source.map((row) =>
    row.Region === 'North' && row.Date === '2024-04-01' ? { ...row, Rate: 44 } : row,
  );
  const revised = applyOperation(
    project,
    { name: 'data.editSource', input: { source, sourceFields: base.sourceFields } },
    context,
  );
  if (!revised.ok) throw Error(revised.message);
  expect([revised.label, revised.notice, revised.project.sequence]).toEqual([
    'Edit the data',
    'The data changed. Review the wording of point notes in Steps.',
    sequence,
  ]);
  const plan = prepareSequence(revised.project.spec, revised.project.sequence, {
    width: 640,
    height: 400,
  });
  if (!plan.ok) throw Error(plan.diagnostics[0].message);
  const zoom = plan.value.resolveStep('zoom');
  if (!zoom.ok) throw Error(zoom.diagnostics[0].message);
  expect(zoom.value.annotations).toMatchObject([
    { id: 'spring', label: 'Spring' },
    { id: 'low', text: 'April low', y: 44 },
  ]);
});
