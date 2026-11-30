/** Value label visibility, placement and formatting admitted by the chart type. */
import {
  type ChartSpec,
  computeFieldFormatContext,
  defaultNumberFormatter,
  resolveNumberFormatter,
} from '@opendata-ai/openchart-core';
import { type JSX, useState } from 'react';
import { deriveChartType, markOf } from '../../../core/chart-type';
import { seriesField } from '../../../core/chart-types/shape';
import { encodingRows } from '../../../core/composition';
import type { OperationName } from '../../../core/operations/types';
import {
  dataLabelsValue,
  endpointLabelsValue,
  labelAffixesOf,
  labelPlacementOf,
  stackOf,
} from '../../../core/refine/readers';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Section, Segmented, Select, Switch, TextField } from '../../../ui';
import { ENDPOINT_LABEL_OPTIONS, PLACEMENT_OPTIONS } from './chart-options';
import { NumberFormatSelect } from './NumberFormatSelect';

/** Props for {@link LabelsSection}. @throws Never. */
export interface LabelsSectionProps {
  /** The chart whose labels these are. */
  chart: ChartSpec;
  /** Operations declared for this section. */
  operations?: readonly OperationName[];
}

function labelExample(chart: ChartSpec): string {
  const affixes = labelAffixesOf(chart);
  const channel = chart.encoding.x?.type === 'quantitative' ? chart.encoding.x : chart.encoding.y;
  const field = markOf(chart) === 'arc' ? chart.encoding.theta?.field : channel?.field;
  if (!field || typeof encodingRows(chart)[0]?.[field] !== 'number') return '';
  const values = labelValues(chart, field);
  const percent = markOf(chart) === 'bar' && stackOf(chart) === 'percent';
  const format = affixes.format || channel?.format || (percent ? '.0%' : undefined);
  const context = computeFieldFormatContext(values);
  const formatter = resolveNumberFormatter(format, context) ?? defaultNumberFormatter(context);
  return `${affixes.prefix ?? ''}${formatter(values[0])}${affixes.suffix ?? ''}`;
}

function labelValues(chart: ChartSpec, field: string): number[] {
  const rows = encodingRows(chart);
  if (markOf(chart) !== 'bar' || stackOf(chart) !== 'percent')
    return rows.map((row) => Number(row[field]));
  const category = chart.encoding.x?.type === 'quantitative' ? chart.encoding.y : chart.encoding.x;
  const groupFields = [
    category?.field,
    chart.encoding.column?.field,
    chart.encoding.row?.field,
    chart.encoding.facet?.field,
  ].filter((field) => field !== undefined);
  const keys = rows.map((row) => JSON.stringify(groupFields.map((field) => row[field])));
  const totals = new Map<string, number>();
  for (const [index, row] of rows.entries())
    totals.set(keys[index], (totals.get(keys[index]) ?? 0) + Math.max(0, Number(row[field]) || 0));
  return rows.map((row, index) => {
    const total = totals.get(keys[index]) ?? 0;
    return total > 0 ? Number(row[field]) / total : 0;
  });
}

function labelSummary(chart: ChartSpec): string {
  if (dataLabelsValue(chart) === 'none') return 'Off';
  const { prefix, suffix, format } = labelAffixesOf(chart);
  const affixText = prefix && suffix ? `${prefix} and ${suffix}` : prefix || suffix;
  const detail = affixText || (markOf(chart) === 'arc' && format ? labelExample(chart) : '');
  const values = stackOf(chart) !== 'grouped' && seriesField(chart) ? 'Each part' : 'Values';
  return [values, detail].filter(Boolean).join(', ');
}

/** Shows endpoints or the value-label controls for the current mark. @throws Error When chart observations cannot be resolved. */
export function LabelsSection({ chart, operations = [] }: LabelsSectionProps): JSX.Element {
  const { apply } = useEditor();
  const mark = markOf(chart);
  if (mark === 'line' || mark === 'area')
    return (
      <Section
        title="Labels"
        meta={endpointLabelsValue(chart) === 'off' ? 'Off' : 'Names at line ends'}
      >
        <Field label="Endpoints">
          <Select
            label="Endpoint labels"
            options={ENDPOINT_LABEL_OPTIONS}
            value={endpointLabelsValue(chart)}
            onChange={(choice) => apply({ name: 'labels.setEndpointLabels', input: { choice } })}
          />
        </Field>
      </Section>
    );
  const shown = dataLabelsValue(chart) !== 'none';
  return (
    <Section title="Labels" meta={labelSummary(chart)}>
      <Switch
        label="Show values"
        value={shown}
        onChange={(on) =>
          apply({ name: 'labels.setDataLabels', input: { choice: on ? 'all' : 'none' } })
        }
      />
      {shown && <ValueLabelControls chart={chart} operations={operations} />}
      {mark === 'arc' && (
        <p className="type-caption text-muted">
          {deriveChartType(chart) === 'pie' ? 'A pie' : 'A donut'} has no axes and no sorting:
          slices are ordered by value.
        </p>
      )}
    </Section>
  );
}

function ValueLabelControls({ chart, operations = [] }: LabelsSectionProps) {
  const { apply } = useEditor();
  const placement = operations.includes('labels.setPlacement');
  if (markOf(chart) === 'arc')
    return (
      <Field label="Format">
        <NumberFormatSelect
          label="Label format"
          value={labelAffixesOf(chart).format}
          onChange={(format) =>
            apply({ name: 'labels.setFormat', input: { format: format ?? '' } })
          }
        />
      </Field>
    );
  return (
    <>
      {placement && (
        <Field label="Placement" layout="stack">
          <Segmented
            label="Label placement"
            options={PLACEMENT_OPTIONS}
            value={labelPlacementOf(chart)}
            onChange={(placement) => apply({ name: 'labels.setPlacement', input: { placement } })}
          />
        </Field>
      )}
      {operations.includes('labels.setFormat') && (
        <LabelAffixes chart={chart} placement={placement} />
      )}
    </>
  );
}

function LabelAffixes({ chart, placement }: { chart: ChartSpec; placement: boolean }) {
  const { applyInDialog, state } = useEditor();
  const project = state.history.present;
  const [error, setError] = useState<{ project: typeof project; message: string } | null>(null);
  if (error && error.project !== project) setError(null);
  const commit = (key: 'prefix' | 'suffix', value: string) => {
    const outcome = applyInDialog({ name: 'labels.setFormat', input: { [key]: value } });
    setError(outcome.ok ? null : { project, message: outcome.message });
  };
  const help = `Prefix and suffix. Labels read ${labelExample(chart)}.${placement ? ' Automatic puts a label inside each part tall enough to hold it.' : ''}`;
  const affixes = labelAffixesOf(chart);
  return (
    <Field label="Around values" help={help} error={error?.message}>
      <AffixInput
        label="Prefix"
        value={affixes.prefix ?? ''}
        onCommit={(value) => commit('prefix', value)}
      />
      <AffixInput
        label="Suffix"
        value={affixes.suffix ?? ''}
        onCommit={(value) => commit('suffix', value)}
      />
    </Field>
  );
}

function AffixInput({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: string;
  onCommit(value: string): void;
}) {
  const [saved, setSaved] = useState(value);
  const [draft, setDraft] = useState(value);
  if (saved !== value) {
    setSaved(value);
    setDraft(value);
  }
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        commit();
      }}
    >
      <TextField
        label={label}
        placeholder={label}
        width="short"
        value={draft}
        onChange={setDraft}
        onBlur={commit}
      />
    </form>
  );
}
