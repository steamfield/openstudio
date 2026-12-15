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
