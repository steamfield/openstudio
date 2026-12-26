/**
 * Names what differs between two versions of a chart, in words an agent and a person share. The
 * names are saved in a folder's records and sent by agents, so changing one is a breaking change.
 */
import { sameJson } from './document';
import { altTextOf } from './operations/alt-text';
import type { StudioProject } from './project';

/** The parts a chart is made of, in the order they are listed. A note is `note:<id>` instead. */
export const CHART_PARTS = [
  'title',
  'subtitle',
  'source',
  'byline',
  'notes',
  'alt',
  'type',
  'columns',
  'data',
  'recipe',
  'colors',
  'highlight',
  'axis:x',
  'axis:y',
  'legend',
  'labels',
  'size',
  'motion',
  'theme',
  'map',
  'table',
  'sequence',
  'publish',
  'social',
  'other',
] as const;

/** One of {@link CHART_PARTS}, or a single note by its annotation id. */
export type ChartPart = (typeof CHART_PARTS)[number] | `note:${string}`;

/** A changed part and the changed parts it stands for when it is described or accepted. */
export interface PartGroup {
  part: ChartPart;
  includes: ChartPart[];
}

const NAMES: ReadonlySet<string> = new Set(CHART_PARTS);
const TEXTS = [
  ['title', 'title'],
  ['subtitle', 'subtitle'],
  ['source', 'source'],
  ['byline', 'byline'],
  ['notes', 'footer'],
] as const;

/** Whether `name` is a part's name. A note's name is one whether or not the note exists. */
export function isChartPart(name: string): name is ChartPart {
  return NAMES.has(name) || (name.startsWith('note:') && name.length > 'note:'.length);
}

/** What the text parts and the chart type don't cover, for the scaffold's coarse comparison. */
function rest(project: StudioProject): unknown {
  const { writtenBy: _by, version: _version, chartType: _type, spec, ...kept } = project;
  const { chrome: _chrome, a11y, ...others } = spec;
  return { ...kept, spec: { ...others, a11y: { ...a11y, description: undefined } } };
}

/**
 * The parts that differ between two versions of a chart, in {@link CHART_PARTS} order. Only the
 * text parts and the chart type are told apart so far; any other difference is `other`.
 */
export function changedParts(before: StudioProject, after: StudioProject): ChartPart[] {
  const parts: ChartPart[] = TEXTS.filter(
    ([, key]) => !sameJson(before.spec.chrome?.[key], after.spec.chrome?.[key]),
  ).map(([part]) => part);
  if (altTextOf(before.spec) !== altTextOf(after.spec)) parts.push('alt');
  if (before.chartType !== after.chartType) parts.push('type');
  if (!sameJson(rest(before), rest(after))) parts.push('other');
  return parts;
}

/** Groups parts for wording and for accepting. Never use the groups to decide what changed. */
export function partGroups(parts: readonly ChartPart[]): PartGroup[] {
  return parts.map((part) => ({ part, includes: [] }));
}

/** The parts as a phrase for a sentence, such as "title, legend". */
export function describeParts(parts: readonly ChartPart[]): string {
  return parts.join(', ');
}
