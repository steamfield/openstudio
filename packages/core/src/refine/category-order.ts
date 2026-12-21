/** Reads the category domain order used by OpenChart. */
import type { ChartSpec, DataRow, SortByField } from '@opendata-ai/openchart-core';
import { runTransforms } from '@opendata-ai/openchart-engine';
import { encodingRows } from '../composition';

function categoryNames(rows: DataRow[], field: string): string[] {
  return [...new Set(rows.flatMap((row) => (row[field] == null ? [] : [String(row[field])])))];
}

function fieldOrder(rows: DataRow[], category: string, sort: SortByField): string[] {
  const observations = rows.flatMap((row) =>
    row[category] == null ? [] : [{ category: String(row[category]), value: row[sort.field] }],
  );
  const totals = runTransforms(observations, [
    {
      aggregate: [{ op: sort.op ?? 'sum', field: 'value', as: 'total' }],
      groupby: ['category'],
    },
  ]);
  const direction = sort.order === 'descending' ? -1 : 1;
  return totals
    .sort((a, b) => {
      if (a.total == null) return b.total == null ? 0 : 1;
      if (b.total == null) return -1;
      return direction * (Number(a.total) - Number(b.total));
    })
    .map((row) => String(row.category));
}

/** The categories of a nominal or ordinal axis in OpenChart's domain order. @throws Never. */
export function categoryOrderOf(chart: ChartSpec, axis: 'x' | 'y'): string[] {
  const channel = chart.encoding[axis];
  if (!channel) return [];
  if (channel.scale?.domain !== undefined) return [...new Set(channel.scale.domain.map(String))];
  const rows = encodingRows(chart);
  const sort = channel.sort;
  if (Array.isArray(sort)) {
    const names = categoryNames(rows, channel.field);
    const listed = [...new Set(sort.map(String))].filter((name) => names.includes(name));
    return [...listed, ...names.filter((name) => !listed.includes(name))];
  }
  if (sort && typeof sort === 'object') return fieldOrder(rows, channel.field, sort);
  if (sort === 'x' || sort === '-x' || sort === 'y' || sort === '-y') {
    const target = chart.encoding[sort === 'x' || sort === '-x' ? 'x' : 'y'];
    if (target?.field || target?.aggregate === 'count')
      return fieldOrder(rows, channel.field, {
        field: target.field,
        op: target.aggregate,
        order: sort.startsWith('-') ? 'descending' : 'ascending',
      });
  }
  const names = categoryNames(rows, channel.field);
  if (sort === 'ascending' || sort === 'descending') {
    names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return sort === 'descending' ? names.reverse() : names;
  }
  return names;
}
