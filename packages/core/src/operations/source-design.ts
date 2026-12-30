/** Retains authored settings when the same visualization is rebuilt under new headings. */
import type { ChartSpec, EncodingChannel, TableSpec } from '@opendata-ai/openchart-core';
import { carryOver } from '../chart-types/carry-over';
import { switchNotice } from '../chart-types/switch-notice';
import { dataColumns } from '../import/reading';
import type { StudioProject } from '../project';
import { renamedPolicy } from '../rename-column';
import { exactColors } from '../series-style';
import { chartOf, type SupportedSpec, tableOf } from '../spec-kind';

function tableDesign(
  old: TableSpec,
  next: TableSpec,
  headings: Map<string, string>,
  losses: string[],
): TableSpec {
  const { sort, totalRow: _total, ...settings } = old;
  const byName = new Map(
    old.columns.map((column) => [headings.get(column.key) ?? column.key, column]),
  );
  const columns = next.columns.map((column) => {
    const original = byName.get(column.key);
    if (!original) return column;
    const { key, label, total: _choice, ...style } = original;
    return { ...column, ...style, label: label === key ? column.key : label };
  });
  const order = sort && (headings.get(sort.column) ?? sort.column);
  const keptKeys = new Set(columns.map(({ key }) => key));
  const kept = sort && order && keptKeys.has(order);
  if (sort && !kept) losses.push(`Resets the ${sort.column} sort.`);
  for (const [heading, original] of byName) {
    if (keptKeys.has(heading)) continue;
    const { key, label, total: _choice, sortable, priority: _priority, ...style } = original;
    if (
      Object.values(style).some((value) => value !== undefined) ||
      (label && label !== key) ||
      sortable === false
    )
      losses.push(`Removes the column settings for “${key}”.`);
  }
  return {
    ...settings,
    data: next.data,
    fields: next.fields,
    rowKey: next.rowKey,
    columns,
    ...(kept && { sort: { ...sort, column: order } }),
  };
}

function remap(channel: EncodingChannel, headings: Map<string, string>) {
  return { ...channel, field: headings.get(channel.field) ?? channel.field };
}

function chartDesign(
  old: ChartSpec,
  next: ChartSpec,
  headings: Map<string, string>,
  losses: string[],
) {
  const previous = { ...old };
  const encoding = { ...old.encoding };
  previous.encoding = encoding;
  const tooltip = encoding.tooltip;
  const tips = Array.isArray(tooltip) ? tooltip : tooltip ? [tooltip] : [];
  if (tooltip) encoding.tooltip = tips.map((channel) => remap(channel, headings));
  const color = encoding.color;
  if (color && 'field' in color) encoding.color = remap(color, headings);
  const individual = exactColors(old);
  if (color && 'condition' in color && individual)
    encoding.color = {
      ...color,
      condition: individual.map(({ test, value }) => ({
        test: { ...test, field: headings.get(test.field) ?? test.field },
        value,
      })),
    };
  const built = { ...next };
  built.mark = old.mark;
  built.encoding = { ...next.encoding };
  built.labels = old.labels;
  built.legend = old.legend;
  built.overrides = old.overrides;
  if (encoding.color && 'field' in encoding.color && next.fields?.[encoding.color.field])
    built.encoding.color = encoding.color;
  for (const key of ['x', 'y', 'x2', 'y2'] as const) {
    const prior = old.encoding[key],
      current = next.encoding[key];
    if (!prior || !current || prior.type !== current.type) continue;
    const channel = { ...prior, field: current.field };
    encoding[key] = channel;
    built.encoding[key] = channel;
  }
  const spec = carryOver(previous, built);
  const kept = chartOf(spec)?.encoding.tooltip;
  const fields = new Set(
    (Array.isArray(kept) ? kept : kept ? [kept] : []).map(({ field }) => field),
  );
  for (const { field } of tips)
    if (!fields.has(headings.get(field) ?? field)) losses.push(`Removes ${field} from tooltips.`);
  return { previous, spec };
}

/**
 * Follow column positions on a header toggle and surviving names on a transpose.
 * @throws Error when a chart transform cannot run.
 */
export function readingDesign(before: StudioProject, table: StudioProject, built: SupportedSpec) {
  const losses: string[] = [];
  const headings = new Map<string, string>();
  if (!!before.sourceReading?.transposed === !!table.sourceReading?.transposed) {
    const next = dataColumns(table);
    dataColumns(before).forEach((field, index) => {
      headings.set(field, next[index]);
    });
  }
  if (headings.size) {
    const rename = (field: string) => headings.get(field) ?? field;
    if (before.published) table = { ...table, published: renamedPolicy(before.published, rename) };
    if (before.sourceColumns && chartOf(before.spec))
      table = {
        ...table,
        sourceColumns: before.sourceColumns.map((column) => ({
          ...column,
          key: rename(column.key),
          label: column.label === column.key ? rename(column.key) : column.label,
        })),
      };
  }
  const old = chartOf(before.spec),
    chart = chartOf(built);
  if (old && chart) {
    const { previous, spec } = chartDesign(old, chart, headings, losses);
    const notice = switchNotice({ ...before, spec: previous }, spec);
    if (notice) losses.unshift(notice);
    return { table, spec, losses };
  }
  const original = tableOf(before.spec),
    next = tableOf(built);
  const spec = original && next ? tableDesign(original, next, headings, losses) : built;
  return { table, spec: carryOver(before.spec, spec), losses };
}
