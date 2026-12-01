/** Image controls for a separate, sized render of the current preview. */
import {
  type ImageOptions,
  imageFileName,
  largestScale,
  SIZE_PRESETS,
} from '@openstudio/core/export-options';
import { darkModeOf, exportDarkMode } from '@openstudio/core/theme/dark-mode';
import { type JSX, useMemo } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { effectiveImageOptions } from '../../editor/state/selectors';
import { Button, Checkbox, Field, NumberField, Section, Segmented } from '../../ui';
import { useImageMeasurement } from './useImageMeasurement';

/** Explains a measured raster limit, including a figure that exceeds the limit at 1x. */
function scaleLimitText(maximum: number): string | undefined {
  if (maximum >= 3) return undefined;
  return maximum === 0
    ? 'Too large at 1x. Choose a smaller size.'
    : `Too large at ${maximum + 1}x. Largest available: ${maximum}x`;
}

/** The image section; settings belong to the editor session, rather than the chart. */
export function ImageSection(): JSX.Element {
  const { state, dispatch, isTable, previewSpec, hasData, exportImage } = useEditor();
  const stored = state.imageOptions;
  const options = useMemo(() => effectiveImageOptions(stored, isTable), [stored, isTable]);
  const name = imageFileName(state.history.present, options.format);
  const change = (patch: Partial<ImageOptions>) =>
    dispatch({ type: 'imageOptionsChanged', options: { ...options, ...patch } });
  const { measurement, finished, current } = useImageMeasurement(
    previewSpec,
    options,
    state.previewWidth,
    exportDarkMode(darkModeOf(state.history.present)),
    hasData && state.renderError === null,
    dispatch,
  );
  const vector = options.format === 'svg';
  const maximum = vector || !measurement ? 3 : largestScale(measurement.width, measurement.height);
  const disabled =
    state.exporting ||
    !hasData ||
    state.renderError !== null ||
    !finished ||
    (current && !vector && options.scale > maximum);
  const tooLarge = vector
    ? 'SVG is vector; scale applies to PNG and JPG.'
    : measurement
      ? scaleLimitText(maximum)
      : undefined;
  const scale = vector ? 1 : options.scale;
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
            maxValue={16_384}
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
          isDisabled={vector}
          value={String(options.scale)}
          options={([1, 2, 3] as const).map((scale) => ({
            value: String(scale),
            label: `${scale}x`,
            isDisabled: !vector && Boolean(measurement) && scale > maximum,
          }))}
          onChange={(value) => {
            const scale = Number(value);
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
        <Button variant="secondary" isDisabled={disabled} onPress={() => void exportImage()}>
          {state.exporting ? 'Exporting…' : 'Export image'}
        </Button>
      </div>
      {state.renderError !== null ? (
        <p className="type-caption text-muted">Fix the chart in Visualize to export it.</p>
      ) : (
        measurement && (
          <p className="type-caption text-muted">
            {name} · {vector ? measurement.width : Math.floor(measurement.width * scale)} by{' '}
            {vector ? measurement.height : Math.floor(measurement.height * scale)} px
          </p>
        )
      )}
    </Section>
  );
}
