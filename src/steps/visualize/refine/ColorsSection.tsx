import type { ChartSpec, Encoding } from '@opendata-ai/openchart-core';
import { type JSX, useMemo } from 'react';
import { encodingFields, encodingRows } from '../../../core/composition';
import { changeSeriesColor, seriesColors } from '../../../core/series-style';
import { ColorField, Field, Section, Select } from '../../../ui';
import { fieldOptions, fromOption, NONE, toOption, withNone } from '../../field-options';

/**
 * Section "Colors": "Color by" and, for a nominal color of at most 20 series, one
 * color per series.
 */

/** The most series that get a color row each. */
const MAX_SERIES = 20;

/** Props for {@link ColorsSection}. */
export interface ColorsSectionProps {
  /** The chart whose colors these are. */
  chart: ChartSpec;
  /** Commits a series color change. */
  onChange(spec: ChartSpec): void;
  /** Proposes a "Color by" change; ChartRefine guards and commits it. */
  onEncoding(encoding: Encoding): void;
}

/** The colors section. */
export function ColorsSection({ chart, onChange, onEncoding }: ColorsSectionProps): JSX.Element {
  const rows = encodingRows(chart);
  const color =
    chart.encoding.color && 'field' in chart.encoding.color ? chart.encoding.color : null;
  const colors = useMemo(() => seriesColors(chart), [chart]);
  const series = color ? [...new Set(rows.map((row) => String(row[color.field] ?? '')))] : [];

  const chooseField = (value: string) => {
    const field = fromOption(value);
    const encoding = { ...chart.encoding };
    if (field) encoding.color = { field, type: 'nominal' };
    else delete encoding.color;
    onEncoding(encoding);
  };
  const commitColor = (name: string, hex: string) => {
    const next = hex.toLowerCase();
    if (next !== colors.get(name)?.toLowerCase())
      onChange(changeSeriesColor(chart, colors, name, next));
  };

  return (
    <Section title="Colors">
      <Field label="Color by">
        <Select
          label="Color by"
          options={withNone(fieldOptions(rows, chart.fields, encodingFields(chart)), 'One color')}
          value={color ? toOption(color.field) : NONE}
          onChange={chooseField}
        />
      </Field>
      {color?.type === 'nominal' &&
        series.length <= MAX_SERIES &&
        series.flatMap((name) => {
          const current = colors.get(name);
          return current
            ? [
                <Field key={name} label={name}>
                  <ColorField
                    label={`Color for ${name}`}
                    value={current.toLowerCase()}
                    onChange={(hex) => commitColor(name, hex)}
                  />
                </Field>,
              ]
            : [];
        })}
    </Section>
  );
}
