/**
 * Whether a project's saved size layouts fit its chart: each saved note is one text note in the
 * base list, and every layout that can draw derives a spec OpenChart accepts. Blocked choices (a
 * responsive branch that replaces notes or sets its own legend position) stay valid so they can
 * be reset.
 */

import { validateSpec } from '@opendata-ai/openchart-engine';
import { ProjectFormatError } from '../errors';
import {
  legendConflict,
  legendDormant,
  noteConflict,
  resolveSocialSpec,
  type SocialLayout,
  textNoteOf,
} from '../social-layout';
import { chartOf, type SupportedSpec } from '../spec-kind';
import { readSocialLayouts } from './social-layouts';

/**
 * Checks that every saved note position names exactly one text note in `spec`'s base list.
 * @throws {ProjectFormatError} When `spec` is not a chart, or naming the size and note id of a
 * dangling, repeated or non-text reference.
 */
export function checkSocialReferences(spec: SupportedSpec, layouts: readonly SocialLayout[]): void {
  const chart = chartOf(spec);
  if (!chart) throw new ProjectFormatError('Only charts can keep size layouts.');
  for (const { target, noteOffsets } of layouts) {
    for (const { annotationId } of noteOffsets ?? []) {
      if (!textNoteOf(chart, annotationId))
        throw new ProjectFormatError(
          `“${target.name}” has a saved position for the note “${annotationId}”, which is not a text note on this chart.`,
        );
    }
  }
}

/** Whether a responsive branch blocks any saved choice in `layout`, so it does not draw yet. */
function isBlocked(spec: SupportedSpec, layout: SocialLayout): boolean {
  const chart = chartOf(spec);
  if (!chart) return false;
  const { target, noteOffsets, legendPosition } = layout;
  if (noteOffsets?.length && noteConflict(chart, target)) return true;
  return (
    legendPosition !== undefined &&
    !legendDormant(chart, target) &&
    legendConflict(chart, target, legendPosition) !== undefined
  );
}

/**
 * Reads `value` as saved size layouts for `spec` and checks them against it: shape and limits,
 * note references, and OpenChart's validation of each derived spec that can draw, one at a time.
 * Returns the layouts as fresh records.
 * @throws {ProjectFormatError} When the shape, a limit or a reference is invalid, or a derived
 * spec fails validation, naming the size.
 */
export function checkSocialLayouts(
  spec: SupportedSpec,
  value: unknown,
  verified?: readonly SocialLayout[],
): SocialLayout[] {
  const layouts = readSocialLayouts(value);
  // Only operation results on the identical shared spec can reuse previously checked records.
  const changed =
    verified && Array.isArray(value)
      ? layouts.filter((_, index) => !verified.includes(value[index]))
      : layouts;
  checkSocialReferences(spec, changed);
  for (const layout of changed) {
    if (isBlocked(spec, layout)) continue;
    const { valid, errors } = validateSpec(resolveSocialSpec(spec, layout));
    if (!valid)
      throw new ProjectFormatError(
        `The layout saved for “${layout.target.name}” is invalid. ${errors.map(({ message }) => message).join('\n')}`,
      );
  }
  return layouts;
}
