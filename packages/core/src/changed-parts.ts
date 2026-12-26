/**
 * Names what differs between two versions of a chart, in words an agent and a person share. The
 * names are saved in a folder's records and sent by agents, so changing one is a breaking change.
 */
import { differingParts } from './changed-parts/compare';
import { CHART_PARTS, type ChartPart, noteIdOf } from './changed-parts/names';
import { projectSettings } from './changed-parts/project-settings';
import { sameTheme } from './changed-parts/same-theme';
import { withoutBundledGeometry } from './geography/reference';
import type { StudioProject } from './project';

export { CHART_PARTS, type ChartPart, isChartPart } from './changed-parts/names';
export { type NoteTexts, noteTexts } from './changed-parts/notes';
export { describeParts, type PartGroup, partGroups } from './changed-parts/wording';

/** A part's place in the list. The notes are listed with the words on the chart, after its labels. */
function positionOf(part: ChartPart): number {
  if (noteIdOf(part) !== undefined) return CHART_PARTS.indexOf('labels') + 0.5;
  return (CHART_PARTS as readonly string[]).indexOf(part);
}

/**
 * The parts that differ between two versions of a chart, in {@link CHART_PARTS} order with any
 * notes after the labels. These are the full names: grouping them for a sentence is
 * {@link partGroups}' work. Which build wrote a file, its format version, whether a map's
 * boundaries are loaded and settings written out at their defaults make no difference.
 *
 * @throws {ProjectFormatError} When an annotation list is malformed, which no parsed project has.
 */
export function changedParts(before: StudioProject, after: StudioProject): ChartPart[] {
  if (before === after) return [];
  const [old, next] = [withoutBundledGeometry(before), withoutBundledGeometry(after)];
  const parts = differingParts(projectSettings(old), projectSettings(next));
  if (!sameTheme(old, next)) parts.add('theme');
  return [...parts].sort((a, b) => positionOf(a) - positionOf(b));
}
