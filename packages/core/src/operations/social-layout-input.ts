/** Reading the inputs of the `social.*` operations: a checked target snapshot and its fields. */

import { ProjectFormatError } from '../errors';
import { offsetFitsFrame, SOCIAL_LEGEND_POSITIONS } from '../project-format/social-layouts';
import type { SocialLayout } from '../social-layout';
import { readSocialTarget, type SocialTarget, socialGeometry } from '../social-sizes';
import { readNumber, readObject, readOneOf, readOptional, readString } from './define';
import { OperationInputError } from './types';

/** `social.setNoteOffset`'s input. */
export interface NoteOffsetInput {
  target: SocialTarget;
  annotationId: string;
  dx: number;
  dy: number;
}

/** `social.setLegendPosition`'s input. */
export interface LegendPositionInput {
  target: SocialTarget;
  position: NonNullable<SocialLayout['legendPosition']>;
}

/** `social.reset`'s input: one note, the legend, or everything saved for a size. */
export type ResetInput =
  | { targetId: string; field: 'note'; annotationId: string }
  | { targetId: string; field: 'legend' }
  | { targetId: string; field: 'all' };

/**
 * The complete target snapshot at `input.target`, copied.
 * @throws {OperationInputError} When it is not an exact built-in or a valid personal size.
 */
function readTarget(input: unknown): SocialTarget {
  const value = readObject(input, 'target');
  try {
    return { ...readSocialTarget(value) };
  } catch (cause) {
    if (!(cause instanceof ProjectFormatError)) throw cause;
    throw new OperationInputError(`“target” is not a valid size. ${cause.message}`, { cause });
  }
}

/**
 * Reads a note move.
 * @throws {OperationInputError} Naming the field that is missing, empty, not finite or outside
 * the target's logical frame.
 */
export function readNoteOffsetInput(input: unknown): NoteOffsetInput {
  const target = readTarget(input);
  const annotationId = readString(input, 'annotationId');
  if (annotationId === '') throw new OperationInputError('“annotationId” must not be empty.');
  const dx = readNumber(input, 'dx');
  const dy = readNumber(input, 'dy');
  if (!offsetFitsFrame(target, dx, dy))
    throw new OperationInputError(
      `“dx” and “dy” must stay inside the ${socialGeometry(target).width} by ${socialGeometry(target).height} logical frame.`,
    );
  return { target, annotationId, dx, dy };
}

/**
 * Reads a legend placement.
 * @throws {OperationInputError} When the target or position does not read.
 */
export function readLegendPositionInput(input: unknown): LegendPositionInput {
  return {
    target: readTarget(input),
    position: readOneOf(input, 'position', SOCIAL_LEGEND_POSITIONS),
  };
}

/**
 * Reads a reset. `annotationId` is required for a note and refused for the other fields.
 * @throws {OperationInputError} Naming the field that is missing, empty or not allowed.
 */
export function readResetInput(input: unknown): ResetInput {
  const targetId = readString(input, 'targetId');
  const field = readOneOf(input, 'field', ['note', 'legend', 'all']);
  const annotationId = readOptional(input, 'annotationId', readString);
  if (field === 'legend' || field === 'all') {
    if (annotationId !== undefined)
      throw new OperationInputError('“annotationId” applies only when “field” is note.');
    return { targetId, field };
  }
  if (!annotationId) throw new OperationInputError('“annotationId” is required for a note.');
  return { targetId, field, annotationId };
}
