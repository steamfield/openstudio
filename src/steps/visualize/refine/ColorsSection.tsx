/** Shows the color field and the swatches for individually editable series. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { type JSX, useEffect, useMemo, useState } from 'react';
import { formatRef } from '../../../core/chart-ref';
import { encodingFields, encodingRows } from '../../../core/composition';
import type { StudioProject } from '../../../core/project';
import { seriesColors, seriesNames } from '../../../core/series-style';
import { useEditor } from '../../../editor/EditorProvider';
import { messageOf } from '../../../editor/errors';
import { ColorField, Field, Section, Select } from '../../../ui';
import { fieldOptions, fromOption, NONE, toOption, withNone } from '../../field-options';

/** The most series that get a color row each. */
const MAX_SERIES = 20;

/** Props for {@link ColorsSection}. */
export interface ColorsSectionProps {
  /** The chart whose colors these are. */
  chart: ChartSpec;
}

function useSeriesColors(chart: ChartSpec) {
  const palette = useMemo(() => {
    try {
      return { colors: seriesColors(chart) };
    } catch (cause) {
      return { cause };
    }
  }, [chart]);
  useEffect(() => {
    // Leave the compile message to the preview and retain its cause in the console.
    if ('cause' in palette)
      console.error('Refine could not read the series swatches.', palette.cause);
  }, [palette]);
  return palette.colors;
}

/** The colors section. */
export function ColorsSection({ chart }: ColorsSectionProps): JSX.Element {
  const { apply, applyInDialog, state } = useEditor();
  const project = state.history.present;
  const [fieldError, setFieldError] = useState<{ project: StudioProject; message: string } | null>(
    null,
  );
  if (fieldError && fieldError.project !== project) setFieldError(null);
  const rows = encodingRows(chart);
  const color =
    chart.encoding.color && 'field' in chart.encoding.color ? chart.encoding.color : null;
  const colors = useSeriesColors(chart);
  const series = seriesNames(chart, rows);

  function setColorField(value: string) {
    try {
      applyInDialog({ name: 'colors.setField', input: { field: fromOption(value) ?? '' } });
      setFieldError(null);
    } catch (cause) {
      setFieldError({ project, message: messageOf(cause) });
    }
  }

  function setColor(name: string, color: string) {
    apply({
      name: 'colors.setSeriesColor',
      input: { ref: formatRef({ kind: 'series', name }), color },
    });
  }

  return (
    <Section title="Colors">
      <Field label="Color by" error={fieldError?.message}>
        <Select
          label="Color by"
          options={withNone(fieldOptions(rows, chart.fields, encodingFields(chart)), 'One color')}
          value={color ? toOption(color.field) : NONE}
          onChange={setColorField}
        />
      </Field>
      {color?.type === 'nominal' &&
        series.length <= MAX_SERIES &&
        series.flatMap((name) => {
          const current = colors?.get(name);
          return current
            ? [
                <Field key={name} label={name}>
                  <ColorField
                    label={`Color for ${name}`}
                    value={current.toLowerCase()}
                    onChange={(color) => setColor(name, color)}
                  />
                </Field>,
              ]
            : [];
        })}
    </Section>
  );
}
