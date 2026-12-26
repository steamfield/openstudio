/** Sequence operations share one validation path before a chart edit enters history. */
import type { SequenceSpec, SequenceStep, SequenceViewSpec } from '@opendata-ai/openchart-core';
import { validateSequence } from '@opendata-ai/openchart-engine';
import type { StudioProject } from '../project';
import { playbackProblem, sequenceWithheld } from '../sequence';
import { sequenceProblem } from '../sequence-problem';
import { callInput, defineOperation, readBoolean, readOptional } from './define';
import { fields, parseEdit, type StepEdit } from './sequence-edit';
import { OperationInputError, OperationRefusedError } from './types';

/**
 * A data refresh can invalidate several independent destinations. Check the edited view
 * and every user of a changed note together, keeping the full clock for validation.
 * Other views resolve to the base only for this check. They stay intact in the file.
 */
function repairsView(project: StudioProject, next: SequenceSpec, edit: StepEdit): boolean {
  if (
    !project.sequence ||
    edit.insert ||
    !(edit.spec || edit.delete || edit.annotations) ||
    sequenceWithheld(project) ||
    !validateSequence(next).ok ||
    !playbackProblem(project.spec, project.sequence)
  )
    return false;
  const notes = new Set(edit.annotations?.map((note) => note.id));
  const view = (id: string, spec: SequenceViewSpec = {}) =>
    id === edit.stepId || spec.annotations?.some((a) => notes.has(a.ref)) ? spec : {};
  const affected = ({ intro, steps, ...rest }: SequenceSpec): SequenceSpec => ({
    ...rest,
    ...(intro && { intro: { ...intro, spec: view('intro', intro.spec) } }),
    steps: steps.map((s) => ({ ...s, spec: view(s.id, s.spec) })),
  });
  return (
    !!playbackProblem(project.spec, affected(project.sequence)) &&
    !playbackProblem(project.spec, affected(next))
  );
}

function checked(project: StudioProject, sequence: SequenceSpec, edit?: StepEdit): StudioProject {
  if (sequenceWithheld({ ...project, sequence }))
    throw new OperationRefusedError(
      'Choose visible data columns for sequence filters and point notes.',
    );
  const problem = playbackProblem(project.spec, sequence);
  if (problem && !(edit && repairsView(project, sequence, edit)))
    throw new OperationRefusedError(problem);
  return { ...project, sequence };
}

function arrange(sequence: SequenceSpec, index: number, edit: StepEdit): SequenceStep[] {
  const introEnd = sequence.intro?.durationMs ?? 0;
  const items = sequence.steps.map((step, i) => {
    const previous = sequence.steps[i - 1];
    return { step, hold: step.atMs - (previous ? previous.atMs + previous.durationMs : introEnd) };
  });
  const current = items[index];
  if (edit.duplicateAs) {
    const step = {
      ...current.step,
      id: edit.duplicateAs,
      name: `${current.step.name ?? current.step.id} copy`,
    };
    items.splice(index + 1, 0, { step, hold: current.hold });
  } else {
    items.splice(index, 1);
    const destination =
      edit.before === null ? items.length : items.findIndex((item) => item.step.id === edit.before);
    if (destination < 0) throw new OperationRefusedError('Choose a different step to move before.');
    items.splice(destination, 0, current);
  }
  let end = introEnd;
  let last = -1;
  return items.map(({ step, hold }) => {
    const atMs = Math.max(last + 1, end + hold);
    last = atMs;
    end = atMs + step.durationMs;
    return { ...step, atMs };
  });
}

function reviseSteps(sequence: SequenceSpec, edit: StepEdit) {
  const { steps } = sequence;
  const index = steps.findIndex((s) => s.id === edit.stepId);
  if (edit.insert) {
    if (index >= 0) throw new OperationRefusedError('Choose an unused ID for the new step.');
    if (edit.atMs === undefined || edit.durationMs === undefined || !edit.spec)
      throw new OperationInputError('Supply a start, duration and view for the new step.');
    const added: SequenceStep = {
      id: edit.stepId,
      atMs: edit.atMs,
      durationMs: edit.durationMs,
      spec: edit.spec,
    };
    if (edit.name) added.name = edit.name;
    if (edit.ease) added.ease = edit.ease;
    return [...steps, added].sort((a, b) => a.atMs - b.atMs);
  }
  if (index < 0) throw new OperationRefusedError('Choose an existing sequence step.');
  if (edit.delete) return steps.filter((_, i) => i !== index);
  if (edit.duplicateAs || edit.before !== undefined) return arrange(sequence, index, edit);
  const prior = steps[index];
  const next = {
    ...prior,
    atMs: edit.atMs ?? prior.atMs,
    durationMs: edit.durationMs ?? prior.durationMs,
  };
  if (edit.ease) next.ease = edit.ease;
  if (edit.name) next.name = edit.name;
  if (edit.spec) next.spec = edit.spec;
  const previous = steps[index - 1];
  const earliest = previous
    ? previous.atMs + Math.max(1, previous.durationMs)
    : (sequence.intro?.durationMs ?? 0);
  if (next.atMs < earliest)
    throw new OperationRefusedError(
      `Start “${next.name ?? next.id}” at ${earliest / 1000} s (${earliest} ms) or later.`,
    );
  const following = steps[index + 1];
  if (
    !edit.moveFollowing &&
    following &&
    next.atMs + Math.max(1, next.durationMs) > following.atMs
  ) {
    const latest = following.atMs - Math.max(1, next.durationMs);
    throw new OperationRefusedError(
      `Finish before “${following.name ?? following.id}” at ${following.atMs / 1000} s. ${latest >= earliest ? `Start by ${latest / 1000} s` : 'Shorten the duration'} or move following steps too.`,
    );
  }
  const shift = next.atMs + next.durationMs - (prior.atMs + prior.durationMs);
  return steps.map((s, i) =>
    i === index ? next : i > index && edit.moveFollowing ? { ...s, atMs: s.atMs + shift } : s,
  );
}

function revise(project: StudioProject, edit: StepEdit) {
  if (!project.sequence) throw new OperationRefusedError('Create a sequence first.');
  const sequence = { ...project.sequence };
  if (edit.stepId === 'intro') {
    if (edit.delete || edit.duplicateAs || edit.before !== undefined)
      throw new OperationRefusedError('Intro stays first. Set its style to none to skip it.');
    const previous = sequence.intro?.durationMs ?? 0;
    const style = edit.style ?? sequence.intro?.style ?? 'none';
    const durationMs = edit.durationMs ?? (style === 'none' ? 0 : previous);
    sequence.intro = {
      ...sequence.intro,
      style,
      durationMs,
      ...(edit.spec ? { spec: edit.spec } : {}),
    };
    if (edit.moveFollowing)
      sequence.steps = sequence.steps.map((s) => ({ ...s, atMs: s.atMs + durationMs - previous }));
  } else sequence.steps = reviseSteps(sequence, edit);
  if (edit.annotations) {
    const notes = new Map(sequence.annotations?.map((a) => [a.id, a]));
    for (const a of edit.annotations) notes.set(a.id, a);
    sequence.annotations = [...notes.values()];
  }
  return checked(project, sequence, edit);
}

/** Creation, targeted revision and removal are shared by all three authoring surfaces. */
export const sequenceOperations = [
  defineOperation({
    name: 'sequence.set',
    callInput: callInput<{ sequence: SequenceSpec; replace?: boolean }>(),
    parse(input) {
      const value = fields(input, ['sequence', 'replace']);
      const result = validateSequence(value.sequence);
      if (!result.ok) throw new OperationInputError(sequenceProblem(result.diagnostics[0]));
      return { sequence: result.value, replace: readOptional(input, 'replace', readBoolean) };
    },
    label: (_, before) => (before.sequence ? 'Replace sequence' : 'Create sequence'),
    run(project, { sequence, replace }) {
      if (project.sequence && !replace)
        throw new OperationRefusedError(
          'A sequence already exists. Set replace to true to replace it.',
        );
      return checked(project, structuredClone(sequence));
    },
  }),
  defineOperation({
    name: 'sequence.edit',
    callInput: callInput<StepEdit>(),
    parse: parseEdit,
    label(edit, before) {
      const name = before.sequence?.steps.find((s) => s.id === edit.stepId)?.name ?? edit.stepId;
      if (edit.stepId === 'intro') return 'Edit intro';
      if (edit.insert) return `Add “${edit.name ?? edit.stepId}”`;
      if (edit.delete) return `Delete “${name}”`;
      if (edit.duplicateAs) return `Duplicate “${name}”`;
      if (edit.before !== undefined) return `Reorder “${name}”`;
      if (edit.name || edit.spec || edit.annotations) return `Edit “${name}”`;
      if (edit.atMs !== undefined)
        return `Move “${name}”${edit.moveFollowing ? ' and following steps' : ''} to ${edit.atMs / 1000} s`;
      return `Change timing for “${name}”`;
    },
    run: revise,
  }),
  defineOperation({
    name: 'sequence.remove',
    callInput: callInput<Record<string, never>>(),
    parse: (input) => fields(input, []),
    label: () => 'Remove sequence',
    run({ sequence, ...project }) {
      if (!sequence) throw new OperationRefusedError('There is no sequence to remove.');
      return project;
    },
  }),
] as const;
