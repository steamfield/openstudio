/** Image controls for a separate, sized render of the current preview. */
import {
  fileName,
  type ImageOptions,
  largestScale,
  SIZE_PRESETS,
} from '@openstudio/core/export-options';
import { type JSX, useEffect, useState } from 'react';
import { measureImage } from '../../editor/commands/image-export';
import { useEditor } from '../../editor/EditorProvider';
import { Button, Checkbox, Field, NumberField, Section, Segmented } from '../../ui';

/** The image section; settings belong to the editor session, rather than the chart. */
export function ImageSection(): JSX.Element {
  const { state, dispatch, isTable, previewSpec, hasData, exportAs } = useEditor();
  const options = state.imageOptions;
  const title = state.history.present.spec.chrome?.title;
  const name = fileName(typeof title === 'string' ? title : (title?.text ?? ''), options.format);
  const [measurement, setMeasurement] = useState<{ width: number; height: number } | null>(null);
  const change = (patch: Partial<ImageOptions>) =>
    dispatch({ type: 'imageOptionsChanged', options: { ...options, ...patch } });
  useEffect(() => {
    if (!isTable) return;
    if (
      options.format === 'jpg' ||
      options.size.preset === 'social' ||
      options.size.preset === 'square'
    ) {
      dispatch({
        type: 'imageOptionsChanged',
        options: {
          ...options,
          format: options.format === 'jpg' ? 'png' : options.format,
          size:
            options.size.preset === 'social' || options.size.preset === 'square'
              ? { preset: 'chart' }
              : options.size,
        },
      });
    }
  }, [isTable, options, dispatch]);
  useEffect(() => {
    let active = true;
    setMeasurement(null);
    if (!hasData || state.renderError !== null) return;
    void measureImage(previewSpec, options, state.previewWidth).then(
      (size) => {
        if (active) setMeasurement(size);
      },
      (error: unknown) => {
        if (!active) return;
        console.error('Export failed.', error);
        dispatch({ type: 'exportFailed', message: 'The image could not be made. Try again.' });
      },
    );
    return () => {
      active = false;
    };
  }, [previewSpec, options, state.previewWidth, state.renderError, hasData, dispatch]);
  const maximum = measurement ? largestScale(measurement.width, measurement.height) : 0;
  const disabled =
    state.exporting ||
    !hasData ||
    state.renderError !== null ||
    !measurement ||
    options.scale > maximum;
  const tooLarge =
    measurement && maximum < 3
      ? maximum === 0
        ? 'Too large at 1x. Choose a smaller size.'
        : `Too large at ${maximum + 1}x. Largest available: ${maximum}x`
      : undefined;
  return (
    <Section title="Image">
      <Field label="Format" help={isTable ? 'Tables export as PNG or SVG.' : undefined}>
        <Segmented
          label="Format"
          value={options.format}
          options={[
            { value: 'png', label: 'PNG' },
            { value: 'svg', label: 'SVG' },
            { value: 'jpg', label: 'JPG', isDisabled: isTable },
          ]}
          onChange={(format) =>
            change({ format, background: format === 'jpg' ? 'theme' : options.background })
          }
        />
      </Field>
      <Field
        label="Size"
        layout="stack"
        help={isTable ? "A table's height follows its rows. Choose a width." : undefined}
      >
        <Segmented
          label="Size"
          wrap
          value={options.size.preset}
          options={[
            ...SIZE_PRESETS.map((preset) => ({
              value: preset.id,
              label: preset.label,
              isDisabled: isTable && 'height' in preset,
            })),
            { value: 'custom', label: 'Custom width' },
          ]}
          onChange={(preset) =>
            change({
              size: preset === 'custom' ? { preset, width: state.previewWidth } : { preset },
            })
          }
        />
      </Field>
      {options.size.preset === 'custom' && (
        <Field label="Width">
          <NumberField
            label="Width"
            value={options.size.width}
            minValue={1}
            step={1}
            isRequired
            unit="px"
            onChange={(width) => {
              if (width !== null) change({ size: { preset: 'custom', width } });
            }}
          />
        </Field>
      )}
      <Field label="Scale" help={tooLarge}>
        <Segmented
          label="Scale"
          value={String(options.scale)}
          options={([1, 2, 3] as const).map((scale) => ({
            value: String(scale),
            label: `${scale}x`,
            isDisabled: Boolean(measurement) && scale > maximum,
          }))}
          onChange={(value) => {
            const scale = [1, 2, 3].find((scale) => String(scale) === value);
            if (scale === 1 || scale === 2 || scale === 3) change({ scale });
          }}
        />
      </Field>
      <Field
        label="Background"
        help={options.format === 'jpg' ? 'JPG requires a theme background.' : undefined}
      >
        <Segmented
          label="Background"
          value={options.background}
          options={[
            { value: 'theme', label: 'Theme' },
            { value: 'transparent', label: 'Transparent', isDisabled: options.format === 'jpg' },
          ]}
          onChange={(background) => change({ background })}
        />
      </Field>
      <Checkbox
        label="Chart only, without title and footer"
        value={options.chartOnly}
        onChange={(chartOnly) => change({ chartOnly })}
      />
      <div className="flex">
        <Button variant="secondary" isDisabled={disabled} onPress={() => void exportAs()}>
          {state.exporting ? 'Exporting…' : 'Export image'}
        </Button>
      </div>
      {state.renderError !== null ? (
        <p className="type-caption text-muted">Fix the chart in Visualize to export it.</p>
      ) : (
        measurement && (
          <p className="type-caption text-muted">
            {name} · {Math.round(measurement.width * options.scale)} by{' '}
            {Math.round(measurement.height * options.scale)} px
          </p>
        )
      )}
    </Section>
  );
}
