/** Match labels back to typed values in the transformed rows, including numeric dates. */
import type { SequencePoint as Predicate, SequenceValue } from '@opendata-ai/openchart-core';
import { runTransforms } from '@opendata-ai/openchart-engine';
import { chartOf, type SupportedSpec } from '@openstudio/core/spec-kind';
import { useMemo } from 'react';
import { Combobox, Field } from '../ui';

function scalar(value: unknown): value is SequenceValue {
  return (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}

/** The same data powers line selection and the point picker in both editors. */
export function useSequenceData(spec: SupportedSpec) {
  return useMemo(() => {
    const chart = chartOf(spec);
    const color = chart?.encoding.color;
    const field = color && 'field' in color ? color.field : undefined;
    const x = chart?.encoding.x?.field;
    const y = chart?.encoding.y?.field;
    if (!chart || !field || !x || !y) return;
    const rows = runTransforms(structuredClone(chart.data), structuredClone(chart.transform ?? []));
    const series = new Map<string, SequenceValue>();
    for (const row of rows) {
      const value = row[field];
      if (scalar(value)) series.set(String(value), value);
    }
    return { field, x, y, rows, series };
  }, [spec]);
}

/** Choose a specific observation rather than inferring a date from a formatted label. */
export function SequencePoint({
  data,
  line,
  date,
  change,
  domain,
}: {
  data: NonNullable<ReturnType<typeof useSequenceData>>;
  line: string;
  date?: SequenceValue;
  change: (date: SequenceValue) => void;
  domain?: [string, string];
}) {
  const { x, y, field, rows } = data;
  const values = new Map<string, SequenceValue>();
  const options = rows.flatMap((row) => {
    const value = row[x];
    if (
      !scalar(value) ||
      String(row[field]) !== line ||
      row[y] == null ||
      !Number.isFinite(Number(row[y]))
    )
      return [];
    const ms =
      typeof value === 'number' && Math.abs(value) >= 10000 ? value : Date.parse(String(value));
    if (domain && (ms < Date.parse(domain[0]) || ms > Date.parse(domain[1]))) return [];
    const key = JSON.stringify(value);
    if (values.has(key)) return [];
    values.set(key, value);
    return [{ value: key, label: String(value), meta: String(row[y]) }];
  });
  return (
    <Field label="Point date">
      <Combobox
        label="Point date"
        options={options}
        placeholder={options.length ? 'Choose a date' : 'No points in range'}
        value={date === undefined ? null : JSON.stringify(date)}
        onChange={(key) => {
          const next = values.get(key);
          if (next !== undefined) change(next);
        }}
      />
    </Field>
  );
}

/** Return a simple point's existing choice without rewriting compound predicates. */
export function pointValue(point: Predicate, field: string): SequenceValue | undefined {
  if ('and' in point)
    return point.and.map((p) => pointValue(p, field)).find((v) => v !== undefined);
  if (point.field === field && 'equal' in point) return point.equal;
}
