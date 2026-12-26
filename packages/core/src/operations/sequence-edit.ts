/** Parse a single authoring action before reading any data. */
import type { SequenceSpec, SequenceStep } from '@opendata-ai/openchart-core';
import { validateSequence } from '@opendata-ai/openchart-engine';
import { sequenceProblem } from '../sequence-problem';
import { readBoolean, readNumber, readObject, readOneOf, readOptional, readString } from './define';
import { OperationInputError } from './types';

/** A partial change, or an exclusive list operation. null moves a step to the end. */
export type StepEdit = {
  stepId: string;
  atMs?: number;
  durationMs?: number;
  name?: string;
  spec?: SequenceStep['spec'];
  ease?: SequenceStep['ease'];
  moveFollowing?: boolean;
  duplicateAs?: string;
  before?: string | null;
  delete?: true;
  insert?: true;
  annotations?: SequenceSpec['annotations'];
  style?: NonNullable<SequenceSpec['intro']>['style'];
};

/** @throws {OperationInputError} For unknown fields. */
export function fields(input: unknown, keys: string[]) {
  const value = readObject(input, []);
  for (const key of Object.keys(value))
    if (!keys.includes(key)) throw new OperationInputError(`Unknown sequence field “${key}”.`);
  return value;
}

function identifier(input: unknown, key: string) {
  const id = readString(input, key);
  if (!id.trim()) throw new OperationInputError(`Supply a nonempty ${key}.`);
  return id;
}

/** @throws {OperationInputError} If a step action is incomplete or ambiguous. */
export function parseEdit(input: unknown): StepEdit {
  const value = readObject(input, []);
  const stepId = identifier(input, 'stepId');
  for (const key of ['before', 'duplicateAs', 'delete'] as const) {
    if (value[key] === undefined) continue;
    fields(input, ['stepId', key]);
    if (key === 'before')
      return { stepId, before: value.before === null ? null : identifier(input, key) };
    if (key === 'duplicateAs') return { stepId, duplicateAs: identifier(input, key) };
    if (value.delete !== true)
      throw new OperationInputError('Set delete to true to delete a step.');
    return { stepId, delete: true };
  }
  const opening = stepId === 'intro';
  fields(input, [
    'stepId',
    'durationMs',
    'spec',
    'annotations',
    'moveFollowing',
    ...(opening ? ['style'] : ['name', 'atMs', 'ease', 'insert']),
  ]);
  const atMs = readOptional(input, 'atMs', readNumber);
  const durationMs = readOptional(input, 'durationMs', readNumber);
  const moveFollowing = readOptional(input, 'moveFollowing', readBoolean);
  const ease = readOptional(input, 'ease', (o, k) => readOneOf(o, k, ['smooth', 'gentle']));
  const style = readOptional(input, 'style', (o, k) => readOneOf(o, k, ['draw', 'fade', 'none']));
  const name = value.name === undefined ? undefined : identifier(input, 'name');
  if (
    value.insert !== undefined &&
    (value.insert !== true ||
      atMs === undefined ||
      durationMs === undefined ||
      value.spec === undefined)
  )
    throw new OperationInputError(
      'Insert needs insert true, a new step ID, atMs, durationMs and spec.',
    );
  if (
    [atMs, durationMs, ease, name, value.spec, value.annotations, style].every(
      (v) => v === undefined,
    )
  )
    throw new OperationInputError('Supply a start, duration, name, view or easing.');
  for (const v of [atMs, durationMs])
    if (v !== undefined && (!Number.isSafeInteger(v) || v < 0))
      throw new OperationInputError('Use whole, nonnegative milliseconds.');
  const edit: StepEdit = { stepId, atMs, durationMs, moveFollowing, ease, style, name };
  if (value.insert) edit.insert = true;
  if (value.spec !== undefined || value.annotations !== undefined) {
    const checked = validateSequence({
      version: 1,
      steps: [
        { id: 'view', atMs: 1, durationMs: 1, spec: value.spec === undefined ? {} : value.spec },
      ],
      ...(value.annotations === undefined ? {} : { annotations: value.annotations }),
    });
    if (!checked.ok) throw new OperationInputError(sequenceProblem(checked.diagnostics[0]));
    if (value.spec !== undefined) edit.spec = structuredClone(checked.value.steps[0].spec);
    if (checked.value.annotations) edit.annotations = structuredClone(checked.value.annotations);
  }
  return edit;
}
