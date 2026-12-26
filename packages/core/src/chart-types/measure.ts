/** The measure shown to authors after a chart has been built. */
import {
  isSymbolMap,
  pointColorChannel,
  pointsShareMapRows,
  regionKeyMatch,
} from '../geography/predicates';
import { preparationProblem } from '../preparation';
import type { StudioProject } from '../project';
import { rowIdentities } from '../row-identities';
import { mapOf } from '../spec-kind';
import { profileColumns, readAssignment } from './assign';
import type { ColumnAssignment } from './types';

const MAX_ALTERNATIVES = 5;

// A heading in a receipt cannot start another line of the report.
function heading(name: string): string {
  const line = name.replace(/[\r\n]+/g, ' ');
  return line.length > 100 ? `${line.slice(0, 100)}…` : line;
}

/** The columns a drawing reads. `labels` holds every column that places a map's values. */
interface PlottedColumns extends ColumnAssignment {
  /** The column that colors a symbol map's symbols when another one sizes them. */
  color?: string[];
}

/** The plotted columns in words, and whether another number column could be plotted instead. */
export interface Measure {
  sentence: string;
  hasAlternatives: boolean;
}

const present = (...fields: (string | undefined)[]) =>
  fields.filter((field) => field !== undefined);

/** A map's value and place columns, which its spec holds outside the gallery's roles. */
function mapColumns(project: StudioProject): PlottedColumns {
  const map = mapOf(project.spec);
  if (!map) return {};
  const matched = regionKeyMatch(project)?.columns ?? [];
  if (!isSymbolMap(map)) return { values: present(map.encoding.color?.field), labels: matched };
  const { points } = map;
  const size = points?.size?.field;
  const color = pointColorChannel(points)?.field;
  const coordinates = present(points?.latitude?.field, points?.longitude?.field);
  return {
    values: present(size ?? color),
    labels: coordinates.length ? coordinates : matched,
    color: size === undefined ? [] : present(color),
  };
}

function plottedColumns(project: StudioProject): PlottedColumns {
  return mapOf(project.spec) ? mapColumns(project) : readAssignment(project.spec, project.recipe);
}

function plottedPhrase({
  values,
  labels,
  groupBy,
  end,
  x,
  y,
  size,
  color,
}: PlottedColumns): string | undefined {
  const fields = values ?? y;
  if (!fields?.length) return;
  const by = labels ?? x;
  return (
    fields.map(heading).join(', ') +
    (end?.length ? ` to ${heading(end[0])}` : '') +
    (by?.length ? ` by ${by.map(heading).join(', ')}` : '') +
    (groupBy?.length ? `, grouped by ${heading(groupBy[0])}` : '') +
    (size?.length ? `, sized by ${heading(size[0])}` : '') +
    (color?.length ? `, colored by ${heading(color[0])}` : '')
  );
}

/** The sentence naming the columns that could be plotted instead. */
function alternativesSentence(fields: readonly string[]): string {
  const names = fields.slice(0, MAX_ALTERNATIVES).map(heading).join(', ');
  const rest = fields.length - MAX_ALTERNATIVES;
  const more = rest > 0 ? ` and ${rest} more` : '';
  return `${names}${more} ${fields.length === 1 ? 'is' : 'are'} available.`;
}

/**
 * Describe the actual encoding, including the original columns of a wide comparison.
 * Withhold the sentence for stale rows or a private assignment.
 * Transformed or stacked rows no longer describe the original candidates.
 */
export function readMeasure(
  project: StudioProject,
  withheld: ReadonlySet<string> = rowIdentities(project),
): Measure | undefined {
  if (preparationProblem(project)) return;
  const columns = plottedColumns(project);
  const phrase = plottedPhrase(columns);
  if (!phrase) return;
  const privateField = (field: string) => withheld.has(field) || project.columns?.[field]?.hidden;
  const used = new Set(Object.values(columns).flat());
  if ([...used].some(privateField)) return;
  const only: Measure = { sentence: `${phrase}.`, hasAlternatives: false };
  const map = mapOf(project.spec);
  // Symbols with rows of their own plot none of the map's columns.
  const ownPoints = map && isSymbolMap(map) && !pointsShareMapRows(project.spec, project.geography);
  if (
    ownPoints ||
    ('transform' in project.spec && project.spec.transform?.length) ||
    (columns.values?.length ?? 0) > 1
  )
    return only;
  const alternatives = profileColumns(project.spec)
    .columns.filter(({ field, type }) => type === 'number' && !used.has(field))
    .map(({ field }) => field)
    .filter((field) => !privateField(field));
  if (!alternatives.length) return only;
  return {
    sentence: `${phrase}. ${alternativesSentence(alternatives)}`,
    hasAlternatives: true,
  };
}

/** The sentence of {@link readMeasure}, or undefined when it is withheld. */
export function measureSummary(
  project: StudioProject,
  withheld?: ReadonlySet<string>,
): string | undefined {
  return readMeasure(project, withheld)?.sentence;
}
