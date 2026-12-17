/** Series highlight choices and their rendered colors. */
import { type ChartSpec, resolveTheme } from '@opendata-ai/openchart-core';
import { formatRef } from '@openstudio/core/chart-ref';
import type { OperationName } from '@openstudio/core/operations/types';
import { colorModeOf, highlightOf } from '@openstudio/core/refine/color-controls';
import { paletteSwatches } from '@openstudio/core/refine/palettes';
import { type ReactNode, useContext } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Checkbox, ColorField, Field, Segmented, Select } from '../../../ui';
import { ContrastNote } from './ContrastNote';
import { RefineRowMarkContext } from './refine-mark';

/** Shows highlight checkboxes with editable colors on the highlighted series. @throws Error When theme resolution fails. */
export function HighlightRows({
  chart,
  change,
  operations,
  names,
  highlighted,
  colors,
  onChange,
}: {
  chart: ChartSpec;
  change: ReturnType<typeof useEditor>['applyInDialog'];
  operations: readonly OperationName[];
  names: readonly string[];
  highlighted: readonly string[];
  colors: ReadonlyMap<string, string> | undefined;
  onChange(values: string[]): void;
}) {
  const marked = useContext(RefineRowMarkContext);
  return (
    <>
      <div className="grid">
        {names.map((name) => {
          const checked = highlighted.includes(name);
          const color = colors?.get(name)?.toLowerCase();
          return (
            <div
              key={name}
              aria-current={marked === name ? 'true' : undefined}
              className={`flex items-center justify-between gap-2 px-2 ${checked || marked === name ? 'bg-panel' : ''}`}
            >
              <Checkbox
                label={`Highlight ${name}`}
                hideLabel
                value={checked}
                onChange={(value) =>
                  onChange(
                    names.filter((candidate) =>
                      candidate === name ? value : highlighted.includes(candidate),
                    ),
                  )
                }
              />
              <span
                className={`min-w-0 flex-1 truncate ${checked ? 'type-body-strong' : 'type-body text-ink-2'}`}
              >
                {name || 'Blank series'}
              </span>
              {checked && color && operations.includes('colors.setSeriesColor') ? (
                <div className="grid gap-1">
                  <ColorField
                    label={`${name} color`}
                    value={color}
                    swatches={paletteSwatches(chart, null)}
                    onChange={(color) =>
                      change({
                        name: 'colors.setSeriesColor',
                        input: { ref: formatRef({ kind: 'series', name }), color },
                      })
                    }
                  />
                  <ContrastNote
                    color={color}
                    background={resolveTheme(chart.theme).colors.background}
                  />
                </div>
              ) : (
                <span
                  role="img"
                  aria-label={`${name} is muted`}
                  className="size-5 shrink-0 rounded-xs border border-swatch-edge bg-muted"
                />
              )}
            </div>
          );
        })}
      </div>
      <p className="type-caption text-muted">
        Ticked series keep their color and the rest are drawn in gray.
      </p>
    </>
  );
}

/** Shows the bar highlight and its editable color. @throws Error When theme resolution fails. */
export function BarHighlight({
  chart,
  names,
  color,
  onChange,
  operations,
  change,
}: {
  chart: ChartSpec;
  names: string[];
  color: string | undefined;
  onChange(name: string): void;
  operations: readonly OperationName[];
  change: ReturnType<typeof useEditor>['applyInDialog'];
}) {
  return (
    <>
      <Field label="Highlighted bar">
        <Select
          label="Highlighted bar"
          options={names.map((name) => ({ value: name, label: name || 'Blank category' }))}
          value={highlightOf(chart)[0] ?? null}
          onChange={onChange}
        />
      </Field>
      {color && operations.includes('colors.setHighlightColor') && (
        <Field label="Highlight color">
          <div className="grid gap-1">
            <ColorField
              label="Highlight color"
              value={color.toLowerCase()}
              swatches={paletteSwatches(chart, null)}
              onChange={(color) => change({ name: 'colors.setHighlightColor', input: { color } })}
            />
            <ContrastNote color={color} background={resolveTheme(chart.theme).colors.background} />
          </div>
        </Field>
      )}
    </>
  );
}

/**
 * Switches between normal colors and the chart's highlight controls. Highlight starts on the
 * `preferred` name, such as the clicked bar, or else the first.
 * @throws Error When theme resolution fails.
 */
export function ColorModeControls({
  chart,
  preferred,
  operations,
  names,
  colors,
  bar,
  onChange,
  children,
  change,
  onRefused,
}: {
  chart: ChartSpec;
  preferred?: string;
  operations: readonly OperationName[];
  names: string[];
  colors: Map<string, string> | undefined;
  bar: boolean;
  onChange(values: string[]): void;
  children: ReactNode;
  change: ReturnType<typeof useEditor>['applyInDialog'];
  onRefused(message: string): void;
}) {
  const { applyAll } = useEditor();
  const highlighted = highlightOf(chart);
  const canHighlight = operations.includes('colors.setHighlight') && names.length > 0;
  const first = preferred !== undefined && names.includes(preferred) ? preferred : names[0];
  const modeControl = (
    <Segmented
      fullWidth
      label={bar ? 'Color by' : 'Color mode'}
      options={[
        { value: 'normal', label: bar ? 'Bars' : 'Series' },
        ...(operations.includes('colors.setByValue') ? [{ value: 'value', label: 'Value' }] : []),
        { value: 'highlight', label: 'Highlight' },
      ]}
      value={['highlight', 'value'].includes(colorModeOf(chart)) ? colorModeOf(chart) : 'normal'}
      onChange={(mode) => {
        if (mode === 'value') {
          change({ name: 'colors.setByValue', input: { scheme: 'blue' } });
          return;
        }
        if (colorModeOf(chart) === 'value') {
          if (mode === 'normal') change({ name: 'colors.setByValue', input: { scheme: null } });
          else
            applyAll(
              [
                { name: 'colors.setByValue', input: { scheme: null } },
                {
                  name: 'colors.setHighlight',
                  input: { values: first === undefined ? [] : [first] },
                },
              ],
              `Highlight ${first}`,
              onRefused,
            );
          return;
        }
        onChange(mode === 'highlight' && first !== undefined ? [first] : []);
      }}
    />
  );
  return (
    <>
      {canHighlight && (bar ? <Field label="Color by">{modeControl}</Field> : modeControl)}
      {canHighlight && highlighted.length ? (
        bar ? (
          <BarHighlight
            chart={chart}
            operations={operations}
            change={change}
            names={names}
            color={colors?.get(highlighted[0] ?? '')}
            onChange={(name) => onChange([name])}
          />
        ) : (
          <HighlightRows
            chart={chart}
            operations={operations}
            change={change}
            names={names}
            colors={colors}
            highlighted={highlighted}
            onChange={onChange}
          />
        )
      ) : (
        children
      )}
    </>
  );
}
