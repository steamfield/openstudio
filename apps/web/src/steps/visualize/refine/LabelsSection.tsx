/** Value label visibility, placement and formatting admitted by the chart type. */
import {
  type ChartSpec,
  computeFieldFormatContext,
  formatPercent,
} from '@opendata-ai/openchart-core';
import { deriveChartType, markOf } from '@openstudio/core/chart-type';
import { seriesField } from '@openstudio/core/chart-types/shape';
import type { OperationName } from '@openstudio/core/operations/types';
import { highlightOf } from '@openstudio/core/refine/color-controls';
import { formatExample, labelValues } from '@openstudio/core/refine/label-example';
import {
  dataLabelsValue,
  endpointLabelsValue,
  labelAffixesOf,
  labelPlacementOf,
  stackOf,
} from '@openstudio/core/refine/readers';
import { type JSX, useState } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Checkbox, Field, Section, Segmented, Select, Switch } from '../../../ui';
import { DraftTextField } from '../../DraftTextField';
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
  const values = labelValues(chart);
  if (!values.length) return '';
  if (markOf(chart) === 'arc' && !affixes.format)
    return `${affixes.prefix ?? ''}${formatPercent(values[0])}${affixes.suffix ?? ''}`;
  const percent = markOf(chart) === 'bar' && stackOf(chart) === 'percent';
  const format = affixes.format || channel?.format || (percent ? '.0%' : undefined);
  const context = computeFieldFormatContext(values);
  return formatExample(values[0], format, context, affixes.prefix, affixes.suffix);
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
        {operations.includes('labels.setEndpointAffixes') &&
          endpointLabelsValue(chart) !== 'off' && (
            <LabelAffixes chart={chart} placement={false} endpoints />
          )}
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
      {shown &&
        operations.includes('labels.setHighlightedOnly') &&
        highlightOf(chart).length > 0 && (
          <Checkbox
            label="Label highlighted bars only"
            value={typeof chart.labels === 'object' && chart.labels.highlightedOnly === true}
            onChange={(on) => apply({ name: 'labels.setHighlightedOnly', input: { on } })}
          />
        )}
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
  return (
    <>
      {markOf(chart) === 'arc'
        ? operations.includes('labels.setFormat') && (
            <Field label="Format">
              <NumberFormatSelect
                spec={chart}
                field={chart.encoding.theta?.field ?? ''}
                label="Label format"
                value={labelAffixesOf(chart).format}
                onChange={(format) =>
                  apply({ name: 'labels.setFormat', input: { format: format ?? '' } })
                }
              />
            </Field>
          )
        : placement && (
            <Field label="Placement" layout="stack">
              <Segmented
                label="Label placement"
                options={PLACEMENT_OPTIONS}
                value={labelPlacementOf(chart)}
                onChange={(placement) =>
                  apply({ name: 'labels.setPlacement', input: { placement } })
                }
              />
            </Field>
          )}
      {operations.includes('labels.setFormat') && (
        <LabelAffixes chart={chart} placement={placement} />
      )}
    </>
  );
}

function LabelAffixes({
  chart,
  placement,
  endpoints = false,
}: {
  chart: ChartSpec;
  placement: boolean;
  endpoints?: boolean;
}) {
  const { applyInDialog, state } = useEditor();
  const project = state.history.present;
  const [error, setError] = useState<{
    project: typeof project;
    message: string;
    affix: 'prefix' | 'suffix';
  } | null>(null);
  if (error && error.project !== project) setError(null);
  const affixes = endpoints
    ? typeof chart.endpointLabels === 'object'
      ? chart.endpointLabels
      : {}
    : labelAffixesOf(chart);
  const commit = (key: 'prefix' | 'suffix', value: string) => {
    const outcome = applyInDialog(
      endpoints
        ? {
            name: 'labels.setEndpointAffixes',
            input: { prefix: affixes.prefix ?? '', suffix: affixes.suffix ?? '', [key]: value },
          }
        : { name: 'labels.setFormat', input: { [key]: value } },
    );
    setError(outcome.ok ? null : { project, message: outcome.message, affix: key });
  };
  const example = `Labels read ${labelExample(chart)}.${placement ? ' Automatic puts a label inside each part tall enough to hold it.' : ''}`;
  if (stackOf(chart) === 'percent')
    return (
      <p className="type-caption text-muted">
        {endpoints ? 'Percent leaves out the original units.' : example}
      </p>
    );
  return (
    <Field
      layout="stack"
      label="Around values"
      help={endpoints ? undefined : `Prefix and suffix. ${example}`}
      error={error?.message}
    >
      <DraftTextField
        label={endpoints ? 'Endpoint prefix' : 'Prefix'}
        placeholder="Prefix"
        value={affixes.prefix ?? ''}
        error={error?.affix === 'prefix' ? error.message : undefined}
        onCommit={(value) => commit('prefix', value)}
      />
      <DraftTextField
        label={endpoints ? 'Endpoint suffix' : 'Suffix'}
        placeholder="Suffix"
        value={affixes.suffix ?? ''}
        error={error?.affix === 'suffix' ? error.message : undefined}
        onCommit={(value) => commit('suffix', value)}
      />
    </Field>
  );
}
