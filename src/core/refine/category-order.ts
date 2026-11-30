/** Reads the category domain order used by OpenChart. */
import type { ChartSpec, DataRow, SortByField } from '@opendata-ai/openchart-core';
import { runTransforms } from '@opendata-ai/openchart-engine';
import { encodingRows } from '../composition';

function categoryNames(rows: DataRow[], field: string): string[] {
  return [...new Set(rows.flatMap((row) => (row[field] == null ? [] : [String(row[field])])))];
}

function fieldOrder(chart: ChartSpec, category: string, sort: SortByField): string[] {
  const names = categoryNames(chart.data, category);
  const op = sort.op ?? 'sum';
  // Sort sugar gives distinct a zero score; the aggregate transform counts distinct values.
  if (op === 'distinct') return names;
  const observations = chart.data.flatMap((row) => {
    if (row[category] == null) return [];
    const value = op === 'count' ? 1 : Number(row[sort.field]);
    return Number.isFinite(value) ? [{ category: String(row[category]), value }] : [];
  });
  const totals = new Map(
    runTransforms(observations, [
      {
        aggregate: [{ op, field: 'value', as: 'total' }],
        groupby: ['category'],
      },
    ]).map((row) => [String(row.category), Number(row.total)]),
  );
  const direction = sort.order === 'descending' ? -1 : 1;
  return names.sort((a, b) => direction * ((totals.get(a) ?? 0) - (totals.get(b) ?? 0)));
}

/** The categories of a nominal or ordinal axis in OpenChart's domain order. @throws Never. */
export function categoryOrderOf(chart: ChartSpec, axis: 'x' | 'y'): string[] {
  const channel = chart.encoding[axis];
  if (!channel) return [];
  if (channel.scale?.domain !== undefined) return [...new Set(channel.scale.domain.map(String))];
  const sort = channel.sort;
  if (Array.isArray(sort)) {
    const names = categoryNames(chart.data, channel.field);
    const listed = [...new Set(sort.map(String))].filter((name) => names.includes(name));
    return [...listed, ...names.filter((name) => !listed.includes(name))];
  }
  if (sort && typeof sort === 'object') return fieldOrder(chart, channel.field, sort);
  if (sort === 'x' || sort === '-x' || sort === 'y' || sort === '-y') {
    const target = chart.encoding[sort === 'x' || sort === '-x' ? 'x' : 'y'];
    if (target?.field || target?.aggregate === 'count')
      return fieldOrder(chart, channel.field, {
        field: target.field,
        op: target.aggregate,
        order: sort.startsWith('-') ? 'descending' : 'ascending',
      });
  }
  const names = categoryNames(encodingRows(chart), channel.field);
  if (sort === 'ascending' || sort === 'descending') {
    names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return sort === 'descending' ? names.reverse() : names;
  }
  return names;
}
