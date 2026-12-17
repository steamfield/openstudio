/** The columns OpenChart can sum, in table order. */
import type { TableSpec } from '@opendata-ai/openchart-core';
import { compileTable } from '@opendata-ai/openchart-engine';
import { cellVisualization } from './cell-fit';

/** The index distinguishes repeated uses of one field. */
export interface TotalChoice {
  index: number;
  key: string;
  heading: string;
  selected: boolean;
}

/**
 * Ask OpenChart to resolve types, including nominal identifiers like Year and ZIP.
 * It probes the first present value, so it only needs one representative row. No
 * source rows are drawn or formatted while the author is choosing totals.
 */
export function totalChoices(spec: TableSpec): TotalChoice[] {
  const columns = spec.columns.map(({ key, type }) => ({ key, type }));
  if (!columns.length) return [];
  const row = Object.fromEntries(
    columns.map(({ key }) => [key, spec.data.find((r) => r[key] != null)?.[key] ?? null]),
  );
  const resolved = compileTable(structuredClone({ type: 'table' as const, columns, data: [row] }), {
    width: 800,
    height: 400,
    onWarn: () => {},
  });
  return spec.columns.flatMap((column, index) => {
    const { key, label, total } = column;
    const display = cellVisualization(column);
    if (
      resolved.columns[index].type !== 'quantitative' ||
      !['plain', 'bar', 'heatmap'].includes(display)
    )
      return [];
    return [{ key, index, heading: label || key, selected: total !== false }];
  });
}
