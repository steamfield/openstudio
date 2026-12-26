/** Identifies table headings a reader has to expand a row to see. */
import type { TableSpec } from '@opendata-ai/openchart-core';
import { staticColumns } from '../table/static-image';
import type { SizeReport } from './report';

const MAX_HEADINGS = 5;
const MAX_HEADING_LENGTH = 120;

/**
 * Lists only public headings absent from the unexpanded table at this width. Only the `priority`
 * layout hides columns: cards, which is also the default, and scroll show every one.
 */
export function hiddenColumnWarnings(
  table: TableSpec,
  width: number,
  withheld: ReadonlySet<string>,
): SizeReport['checks'] {
  if (table.mobileLayout !== 'priority') return [];
  const visible = new Set(staticColumns(table, width));
  const hidden = table.columns.filter(
    ({ key }, index) => !visible.has(index) && !withheld.has(key),
  );
  if (!hidden.length) return [];
  const names = hidden.slice(0, MAX_HEADINGS).map(({ key, label }) => {
    const heading = label || key;
    return JSON.stringify(
      heading.length > MAX_HEADING_LENGTH ? `${heading.slice(0, MAX_HEADING_LENGTH)}…` : heading,
    );
  });
  const rest = hidden.length - names.length;
  const headings = names.join(', ') + (rest ? ` and ${rest} more` : '');
  return [
    {
      code: 'table.hidden-columns',
      severity: 'warning',
      path: '/mobileLayout',
      message: `At ${width} px wide, readers must open row details to see ${headings}. Use table.setPhoneLayout with scroll or tableColumn.setPriority with priority 1.`,
    },
  ];
}
