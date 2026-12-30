import { computeFieldFormatContext, formatPercent } from '@opendata-ai/openchart-core';
import { markOf } from '@openstudio/core/chart-type';
import { encodingRows } from '@openstudio/core/composition';
import {
  chartFormatContext,
  formatExample,
  labelValues,
} from '@openstudio/core/refine/label-example';
import { labelAffixesOf } from '@openstudio/core/refine/readers';
import { chartOf, type SupportedSpec, tableOf } from '@openstudio/core/spec-kind';
import type { SelectOption } from '../../../ui';

/**
 * The number format presets the Refine controls offer, in their menu order.
 * "Automatic" is no format, written as
 * {@link AUTOMATIC} because option values cannot be empty. Pure.
 */

/** The option value that stands for no format. */
export const AUTOMATIC = '__auto__';

const PRESETS: readonly SelectOption<string>[] = [
  { value: AUTOMATIC, label: 'Automatic' },
  { value: ',.0f', label: 'Whole numbers' },
  { value: ',.2f', label: 'Two decimals' },
  { value: '.1%', label: 'Percent (fraction times 100)' },
  { value: '.1f%', label: 'Percentage values (0–100)' },
  { value: '$,.0f', label: 'US dollars' },
  { value: '.3~s', label: 'Compact' },
];

/** The selected table column, map measure or arc value. */
export interface FormatSample {
  spec: SupportedSpec;
  field: string;
}

/**
 * Show the first finite observation in every preset. Automatic arc labels show a slice's
 * share, while an explicit format prints the underlying amount.
 * @throws Error If a chart's authored transforms cannot run.
 */
function examples(options: SelectOption<string>[], { spec, field }: FormatSample) {
  const values = encodingRows(spec).map((row) => row[field]);
  const first = values.find(
    (value): value is number => typeof value === 'number' && Number.isFinite(value),
  );
  if (first === undefined) return options;
  const context = {
    ...(tableOf(spec) ? computeFieldFormatContext(values, 'table') : chartFormatContext(values)),
    locale: spec.theme?.locale,
  };
  const chart = chartOf(spec);
  const { prefix = '', suffix = '' } = chart ? labelAffixesOf(chart) : {};
  if (chart && markOf(chart) === 'arc') {
    options = options.filter(({ value }) => value !== '.1%' && value !== '.1f%');
  }
  return options.map((option) => {
    const format = toFormat(option.value);
    const meta =
      chart && !format
        ? formatPercent(labelValues({ ...chart, labels: {} })[0], { locale: context.locale })
        : formatExample(first, format, context, prefix, suffix);
    return { ...option, meta };
  });
}

/**
 * The presets, led by "Custom · <format>" when `current` is a format no preset
 * has, so an authored format stays visible and selectable.
 */
export function numberFormatOptions(
  current?: string,
  sample?: FormatSample,
): SelectOption<string>[] {
  const isCustom = !!current && !PRESETS.some((preset) => preset.value === current);
  const options = isCustom
    ? [{ value: current, label: `Custom · ${current}` }, ...PRESETS]
    : [...PRESETS];
  return sample ? examples(options, sample) : options;
}

/** The option value for a format: the format itself, or {@link AUTOMATIC} for none. */
export function formatOption(format?: string): string {
  return format ? format : AUTOMATIC;
}

/** The format an option value stands for, or undefined for {@link AUTOMATIC}. */
export function toFormat(value: string): string | undefined {
  return value === AUTOMATIC ? undefined : value;
}
