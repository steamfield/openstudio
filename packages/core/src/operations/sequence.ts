import type { SequenceSpec, SequenceStep } from '@opendata-ai/openchart-core';
import { validateSequence } from '@opendata-ai/openchart-engine';
import type { StudioProject } from '../project';
import { playbackProblem, sequenceProblem } from '../sequence';
import {
  callInput,
  defineOperation,
  readBoolean,
  readNumber,
  readObject,
  readOneOf,
  readOptional,
  readString,
} from './define';
import { OperationInputError, OperationRefusedError } from './types';

type TimingEdit = {
  stepId: string;
  atMs?: number;
  durationMs?: number;
  ease?: SequenceStep['ease'];
  moveFollowing?: boolean;
};

function fields(input: unknown, keys: string[]) {
  const value = readObject(input, []);
  for (const key of Object.keys(value))
    if (!keys.includes(key)) throw new OperationInputError(`Unknown sequence field “${key}”.`);
  return value;
}
function parseEdit(input: unknown): TimingEdit {
  fields(input, ['stepId', 'atMs', 'durationMs', 'ease', 'moveFollowing']);
  const stepId = readString(input, 'stepId');
  const atMs = readOptional(input, 'atMs', readNumber);
  const durationMs = readOptional(input, 'durationMs', readNumber);
  const moveFollowing = readOptional(input, 'moveFollowing', readBoolean);
  const ease = readOptional(input, 'ease', (obj, path) =>
    readOneOf(obj, path, ['smooth', 'gentle']),
  );
  if (atMs === undefined && durationMs === undefined && !ease)
    throw new OperationInputError('Supply a start, duration or easing.');
  for (const v of [atMs, durationMs])
    if (v !== undefined && (!Number.isSafeInteger(v) || v < 0))
      throw new OperationInputError('Use whole, nonnegative milliseconds.');
  return { stepId, atMs, durationMs, moveFollowing, ease };
}
function checked(project: StudioProject, sequence: SequenceSpec): StudioProject {
  const problem = playbackProblem(project.spec, sequence);
  if (problem) throw new OperationRefusedError(problem);
  return { ...project, sequence };
}
function retime(project: StudioProject, edit: TimingEdit) {
  const sequence = project.sequence;
  const index = sequence?.steps.findIndex((s) => s.id === edit.stepId) ?? -1;
  if (!sequence || index < 0) throw new OperationRefusedError('Choose an existing sequence step.');
  const prior = sequence.steps[index];
  const next = {
    ...prior,
    atMs: edit.atMs ?? prior.atMs,
    durationMs: edit.durationMs ?? prior.durationMs,
  };
  if (edit.ease) next.ease = edit.ease;
  const previous = sequence.steps[index - 1];
  const earliest = previous
    ? previous.atMs + Math.max(1, previous.durationMs)
    : (sequence.intro?.durationMs ?? 0);
  if (next.atMs < earliest)
    throw new OperationRefusedError(`Set ${prior.id}.atMs to ${earliest} or later.`);
  const shift = next.atMs + next.durationMs - (prior.atMs + prior.durationMs);
  const steps = sequence.steps.map((step, i) => {
    if (i === index) return next;
    if (i > index && edit.moveFollowing) return { ...step, atMs: step.atMs + shift };
    return step;
  });
  return checked(project, { ...sequence, steps });
}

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
    callInput: callInput<TimingEdit>(),
    parse: parseEdit,
    label(edit, before) {
      const name = before.sequence?.steps.find((s) => s.id === edit.stepId)?.name ?? edit.stepId;
      if (edit.atMs !== undefined)
        return `Move “${name}”${edit.moveFollowing ? ' and following steps' : ''} to ${edit.atMs / 1000} s`;
      return `Change timing for “${name}”`;
    },
    run: retime,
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
