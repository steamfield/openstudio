/** Report publication scope without adding row samples or disclosing protected fields. */
import { withheldColumns } from '@openstudio/core/assistant/withheld';
import { EmbedRefusedError, UNATTACHED_EXPORT_REFUSAL } from '@openstudio/core/embed-document';
import type { StudioProject } from '@openstudio/core/project';
import {
  inspectPublication,
  type Publication,
  type ReaderTable,
} from '@openstudio/core/publication';

const MAX_NAMES = 20;
const MAX_NAME_LENGTH = 100;

function names(columns: string[], withheld: Set<string>): string {
  const eligible = columns.filter((column) => !withheld.has(column));
  if (!eligible.length) return 'none';
  const shown: string[] = [];
  for (const column of eligible) {
    if (shown.length === MAX_NAMES) break;
    const quoted = JSON.stringify(column).replaceAll('<', '\\u003c');
    if (quoted.length <= MAX_NAME_LENGTH) shown.push(quoted);
  }
  const missing = eligible.length - shown.length;
  return (
    (shown.join(', ') || 'no names shown') + (missing ? ` (incomplete, ${missing} omitted)` : '')
  );
}

function describe({ columns, rows }: ReaderTable, withheld: Set<string>): string {
  return `${rows} ${rows === 1 ? 'row' : 'rows'}, ${names(columns, withheld)}`;
}

/**
 * Describe the saved publication policy without loading a bundled map just to read the chart.
 * @throws {ProjectFormatError} If called on a stale preparation.
 */
export function publicationSummary(project: StudioProject): string {
  const { shipped, embed, offer, staying } = inspectPublication(project);
  const { rows, points } = withheldColumns(project);
  const lines = [
    'Publication (inChart means present in prepared data).',
    `Publish CSV: ${describe({ columns: shipped.columns, rows: shipped.rows.length }, rows)}.`,
  ];
  const unchecked = embed instanceof Error && embed.message === UNATTACHED_EXPORT_REFUSAL;
  if (embed instanceof EmbedRefusedError) {
    lines.push(
      points.has(embed.column)
        ? 'Embed: blocked. The chart needs an unpublished identifier. Review Embed in Publish.'
        : `Embed: blocked. The chart needs an unpublished column, ${names([embed.column], points)}.`,
    );
  } else if (embed instanceof Error) {
    lines.push(
      unchecked
        ? 'Embed: not checked by read_chart. Publish loads the map boundaries and checks the embed.'
        : 'Embed: blocked. Check sequence playback in Publish.',
    );
  } else {
    lines.push(`Embed: ${describe(embed.table, rows)}.`);
    if (embed.points) lines.push(`Embed points: ${describe(embed.points, points)}.`);
    if (shipped.regionKeys) lines.push('The embed matches rows to regions.');
  }
  const status = embed instanceof Error ? 'blocked' : 'ready';
  lines.push(downloadLine(offer, unchecked ? 'unchecked' : status, rows));
  lines.push(...foldedLines(shipped, rows));
  lines.push(`Stays in the project: ${stayingNames(staying, rows, project)}.`);
  return lines.join('\n');
}

function stayingNames(staying: string[], rows: Set<string>, project: StudioProject) {
  const hidden = staying.filter((name) => project.columns?.[name]?.hidden).length;
  const list = names(staying, rows);
  if (!hidden) return list;
  return `${list === 'none' ? '' : `${list}, `}${hidden} hidden ${hidden === 1 ? 'column' : 'columns'}`;
}

function foldedLines(shipped: Publication['shipped'], rows: Set<string>) {
  const lines: string[] = [];
  for (const { value, sources } of shipped.folded ?? []) {
    if (!shipped.columns.includes(value) && !shipped.getTheData?.columns.includes(value)) continue;
    if (!rows.has(value) && sources.some((name) => !rows.has(name)))
      lines.push(`${names([value], rows)} includes values from ${names(sources, rows)}.`);
  }
  return lines;
}

function downloadLine(
  offer: Publication['offer'],
  status: 'ready' | 'unchecked' | 'blocked',
  rows: Set<string>,
): string {
  if (offer === 'off') return 'Get the data: off.';
  if (offer === 'unavailable')
    return 'Get the data: configured with no current columns. No reader link.';
  if (status === 'unchecked')
    return `Get the data (configured, embed unchecked): ${describe(offer, rows)}.`;
  return `Get the data${status === 'blocked' ? ' (configured only, embed unavailable)' : ''}: ${describe(offer, rows)}.`;
}
