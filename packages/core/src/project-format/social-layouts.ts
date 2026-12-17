/**
 * The saved shape of `socialLayouts`: plain records, a known target per entry, bounded lists and
 * finite offsets inside the target's logical frame. References to the chart's notes are checked
 * separately, in `social-layout.ts`, once the spec has been read.
 */

import type { LegendPosition } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '../errors';
import type { NoteOffset, SocialLayout } from '../social-layout';
import { readSavedSocialTarget, type SocialTarget, socialGeometry } from '../social-sizes';
import { isPlainObject } from './fields';

/** The most sizes one chart keeps changes for. */
export const MAX_SOCIAL_LAYOUTS = 32;

/** The most note positions one size keeps. */
export const MAX_NOTE_OFFSETS = 256;

/** The legend choices a size may save: `legend.setPosition`'s six positions and `auto`. */
export const SOCIAL_LEGEND_POSITIONS: readonly (LegendPosition | 'auto')[] = [
  'auto',
  'top',
  'top-left',
  'right',
  'bottom',
  'bottom-right',
  'inline',
];

const LAYOUT_KEYS = ['target', 'noteOffsets', 'legendPosition'];
const OFFSET_KEYS = ['annotationId', 'dx', 'dy'];

function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

/** Whether `value` is a finite number no further than `limit` from zero. */
function withinFrame(value: unknown, limit: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;
}

/**
 * Whether an offset fits the target's logical frame: at most its width across and its height down.
 */
export function offsetFitsFrame(target: SocialTarget, dx: number, dy: number): boolean {
  const { width, height } = socialGeometry(target);
  return withinFrame(dx, width) && withinFrame(dy, height);
}

/**
 * Reads one saved note position, copied.
 * @throws {ProjectFormatError} When the record has extra or missing fields, an empty id or an
 * offset that is not a finite number inside the frame.
 */
function readNoteOffset(value: unknown, target: SocialTarget): NoteOffset {
  if (
    !isPlainObject(value) ||
    !hasOnlyKeys(value, OFFSET_KEYS) ||
    typeof value.annotationId !== 'string' ||
    value.annotationId === '' ||
    typeof value.dx !== 'number' ||
    typeof value.dy !== 'number'
  )
    throw new ProjectFormatError(`The note positions saved for “${target.name}” are invalid.`);
  if (!offsetFitsFrame(target, value.dx, value.dy))
    throw new ProjectFormatError(
      `A note position saved for “${target.name}” is outside its ${socialGeometry(target).width} by ${socialGeometry(target).height} logical frame.`,
    );
  return { annotationId: value.annotationId, dx: value.dx, dy: value.dy };
}

/**
 * Reads a size's note positions, copied, in saved order.
 * @throws {ProjectFormatError} When the list is empty, too long, repeats a note or holds an
 * invalid position.
 */
function readNoteOffsets(value: unknown, target: SocialTarget): NoteOffset[] {
  if (!Array.isArray(value) || value.length === 0)
    throw new ProjectFormatError(`The note positions saved for “${target.name}” are invalid.`);
  if (value.length > MAX_NOTE_OFFSETS)
    throw new ProjectFormatError(
      `“${target.name}” can keep up to ${MAX_NOTE_OFFSETS} note positions.`,
    );
  const seen = new Set<string>();
  return value.map((entry) => {
    const offset = readNoteOffset(entry, target);
    if (seen.has(offset.annotationId))
      throw new ProjectFormatError(
        `“${target.name}” saves a position for the note “${offset.annotationId}” more than once.`,
      );
    seen.add(offset.annotationId);
    return offset;
  });
}

/**
 * Reads one size's saved changes, copied.
 * @throws {ProjectFormatError} When the record has extra fields, no target, no change, or a
 * field that does not read.
 */
function readSocialLayout(value: unknown): SocialLayout {
  if (!isPlainObject(value) || !hasOnlyKeys(value, LAYOUT_KEYS) || !Object.hasOwn(value, 'target'))
    throw new ProjectFormatError('Each saved size layout needs a target and at least one change.');
  const target = { ...readSavedSocialTarget(value.target) };
  const layout: SocialLayout = { target };
  if (value.noteOffsets !== undefined)
    layout.noteOffsets = readNoteOffsets(value.noteOffsets, target);
  if (value.legendPosition !== undefined) {
    const position = SOCIAL_LEGEND_POSITIONS.find((choice) => choice === value.legendPosition);
    if (position === undefined)
      throw new ProjectFormatError(`The legend position saved for “${target.name}” is invalid.`);
    layout.legendPosition = position;
  }
  if (layout.noteOffsets === undefined && layout.legendPosition === undefined)
    throw new ProjectFormatError(`The saved layout for “${target.name}” has no changes.`);
  return layout;
}

/**
 * Reads a project's `socialLayouts` into fresh records in saved order. Shape and limits only:
 * whether each note still exists is `checkSocialReferences`'s job.
 * @throws {ProjectFormatError} When the value is not a nonempty list, has more than
 * `MAX_SOCIAL_LAYOUTS` entries, repeats a target id or holds an entry that does not read.
 */
export function readSocialLayouts(value: unknown): SocialLayout[] {
  if (!Array.isArray(value) || value.length === 0)
    throw new ProjectFormatError(
      `The project's "socialLayouts" field must be a nonempty list of size layouts.`,
    );
  if (value.length > MAX_SOCIAL_LAYOUTS)
    throw new ProjectFormatError(`A chart can keep changes for up to ${MAX_SOCIAL_LAYOUTS} sizes.`);
  const seen = new Set<string>();
  return value.map((entry) => {
    const layout = readSocialLayout(entry);
    if (seen.has(layout.target.id))
      throw new ProjectFormatError(`“${layout.target.name}” has more than one saved layout.`);
    seen.add(layout.target.id);
    return layout;
  });
}
