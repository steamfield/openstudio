/** Table settings in MCP reports. Exclude withheld fields even when a file supplies them explicitly. */
import { withheldColumns } from '@openstudio/core/assistant/withheld';
import type { StudioProject } from '@openstudio/core/project';
import { tableOf } from '@openstudio/core/spec-kind';
import { tableImageScope } from '@openstudio/core/table/static-image';
import { totalChoices } from '@openstudio/core/table/totals';

const MAX_FIELDS = 20;

/** Describe the sums actually enabled, with absolute positions for repeated field names. */
export function tableSummary(project: StudioProject): string {
  const table = tableOf(project.spec);
  if (!table?.totalRow) return '';
  const { rows } = withheldColumns(project);
  const selected = totalChoices(table).filter(({ key, selected }) => selected && !rows.has(key));
  const names = selected
    .filter(({ key }) => key.length <= 100)
    .slice(0, MAX_FIELDS)
    .map(
      ({ key, index }) =>
        `${JSON.stringify(key).replaceAll('<', '\\u003c')} (columnIndex ${index})`,
    );
  const more = selected.length - names.length;
  const ending = more ? ` (incomplete, ${more} omitted)` : '';
  return `Totals across all matching rows: ${names.join(', ') || 'no visible fields listed'}${ending}. Check for rates and numeric identifiers before publishing.`;
}

/** Describe an image independently of the table's interactive page. */
export function tablePictureNotes(project: StudioProject, width: number) {
  const table = tableOf(project.spec);
  return table
    ? [
        {
          type: 'text' as const,
          text: tableImageScope(table, width, withheldColumns(project).rows),
        },
      ]
    : [];
}
