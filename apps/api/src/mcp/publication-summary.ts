/** Report publication scope without adding row samples or disclosing protected fields. */
import { withheldColumns } from '@openstudio/core/assistant/withheld';
import {
  EmbedRefusedError,
  inspectPublication,
  type Publication,
  type ReaderTable,
  UNATTACHED_EXPORT_REFUSAL,
} from '@openstudio/core/embed-document';
import type { StudioProject } from '@openstudio/core/project';

const MAX_NAMES = 20;
const MAX_NAME_LENGTH = 100;

function names(columns: string[], withheld: Set<string>): string {
  if (!columns.length) return 'none';
  const shown: string[] = [];
  for (const column of columns) {
    if (shown.length === MAX_NAMES) break;
    if (withheld.has(column)) continue;
    const quoted = JSON.stringify(column).replaceAll('<', '\\u003c');
    if (quoted.length <= MAX_NAME_LENGTH) shown.push(quoted);
  }
  const missing = columns.length - shown.length;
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
  if (embed instanceof EmbedRefusedError) {
    lines.push(
      `Embed: blocked. The chart needs an unpublished column, ${names([embed.column], points)}.`,
    );
  } else if (embed instanceof Error) {
    lines.push(
      embed.message === UNATTACHED_EXPORT_REFUSAL
        ? 'Embed: pending map boundaries.' +
            (shipped.regionKeys ? ' Region matching requires loaded boundaries.' : '')
        : 'Embed: blocked. Check sequence playback in Publish.',
    );
  } else {
    lines.push(`Embed: ${describe(embed.table, rows)}.`);
    if (embed.points) lines.push(`Embed points: ${describe(embed.points, points)}.`);
    if (shipped.regionKeys) lines.push('The embed matches rows to regions.');
  }
  lines.push(downloadLine(offer, embed instanceof Error, rows));
  lines.push(
    `Stays in the project: ${names(
      staying.filter((name) => !rows.has(name)),
      rows,
    )}.`,
  );
  return lines.join('\n');
}

function downloadLine(offer: Publication['offer'], blocked: boolean, rows: Set<string>): string {
  if (offer === 'off') return 'Get the data: off.';
  if (offer === 'unavailable')
    return 'Get the data: configured with no current columns. No reader link.';
  return `Get the data${blocked ? ' (configured only, embed unavailable)' : ''}: ${describe(offer, rows)}.`;
}
