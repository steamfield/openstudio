/**
 * The upload dialog's sentences that are filled from the file: the file row's summary, a field's
 * match count, the left-out and shared-name notes, and the foot's hint. Pure.
 */
import { andList, counted, groupedCount } from '@openstudio/core/geography/wording';
import {
  fileSizeText,
  type IdPropertyCandidate,
  type UploadedBoundaries,
} from '@openstudio/geography/uploaded';
import type { FieldMatch } from './upload-matches';

/** The intro line under the title. */
export const INTRO = 'Each shape in the file becomes a region your rows can match.';
/** The dropzone's line under its heading. */
export const DROP_HINT = 'GeoJSON or TopoJSON, up to 10 MB, in longitude and latitude.';
/** The line under the region names list. */
export const KEPT_FIELDS = 'Only fields that can name a region are kept from the file.';
/** What a field every shape shares says in place of a count. */
export const SAME_EVERYWHERE = 'Same in every shape';
/** The sentence shown while a chosen file is read. */
export const READING = 'Reading the file';
/** Shown when the browser could not read the chosen file. */
export const UNREADABLE = 'The file could not be read. Try choosing it again.';

/** "9 shapes, 1.2 MB", or "3 sets of boundaries, 860 KB" for a TopoJSON with several. */
export function fileSummary(boundaries: UploadedBoundaries): string {
  const { sets, bytes } = boundaries;
  const [only] = sets;
  const what =
    sets.length > 1 || !only ? `${sets.length} sets of boundaries` : counted(only.shapes, 'shape');
  return `${what}, ${fileSizeText(bytes)}`;
}

/**
 * "8 of 10 places match", "1 of 10 places matches", "None match", or nothing when the table has no
 * places to count.
 */
export function matchCount(match: FieldMatch | undefined): string | undefined {
  if (!match || match.places === 0) return undefined;
  if (match.matched === 0) return 'None match';
  const verb = match.matched === 1 ? 'matches' : 'match';
  return `${groupedCount(match.matched)} of ${counted(match.places, 'place')} ${verb}`;
}

/** A field's samples as a line: "New England, Middle Atlantic, East North Central". */
export function samplesLine(candidate: IdPropertyCandidate): string {
  if (candidate.constant) return `${candidate.samples[0] ?? ''} in every shape`;
  return candidate.samples.join(', ');
}

/** "4 shapes in the file are not areas and are left out." */
export function leftOutLine(leftOut: number): string {
  return leftOut === 1
    ? '1 shape in the file is not an area and is left out.'
    : `${counted(leftOut, 'shape')} in the file are not areas and are left out.`;
}

/** The shared-name note's two lines for the chosen field, or undefined when every value differs. */
export function sharedNames(
  candidate: IdPropertyCandidate | undefined,
): { title: string; detail: string } | undefined {
  const [first, ...others] = candidate?.repeated ?? [];
  if (!first) return undefined;
  const detail = `A row for ${first.value} colors all ${groupedCount(first.shapes)}. If they are different places, choose a field that is different in each.`;
  if (others.length === 0)
    return { title: `${groupedCount(first.shapes)} shapes share the name ${first.value}.`, detail };
  return {
    title: `${counted(others.length + 1, 'name')} are shared by more than one shape, such as ${first.value}.`,
    detail,
  };
}

/**
 * The warning for a set none of whose fields matches a place, or undefined when one does: the
 * place column and a few of its places, and that the boundaries can still be used and matched by
 * hand. `best` is the set's best-matching field's match.
 */
export function noMatchWarning(
  fileName: string,
  best: FieldMatch | undefined,
): { title: string; detail: string } | undefined {
  if (!best?.column || best.places === 0 || best.matched > 0) return undefined;
  return {
    title: `No field in ${fileName} matches the places in ${best.column}.`,
    detail: `Places like ${andList(best.unmatched)} are in none of its fields. You can still use these boundaries and match the places by hand in Refine.`,
  };
}

/** The line under the list: which column the rows match on, and where the rest are listed. */
export function placesLine(match: FieldMatch | undefined): string | undefined {
  if (!match?.column) return undefined;
  const left = match.places - match.matched;
  const rest =
    left > 0
      ? ` The ${counted(left, 'place')} left ${left === 1 ? 'is' : 'are'} listed in Refine.`
      : '';
  return `Rows in ${match.column} match on the field you choose.${rest}`;
}
