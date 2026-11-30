/** Series highlight choices and their rendered colors. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { type ReactNode, useContext } from 'react';
import type { OperationName } from '../../../core/operations/types';
import { colorModeOf, highlightOf } from '../../../core/refine/color-controls';
import { Checkbox, Field, Segmented, Select } from '../../../ui';
import { RefineRowMarkContext } from './refine-mark';

/** Shows a checkbox and a static swatch for each series. @throws Never. */
export function HighlightRows({
  names,
  highlighted,
  colors,
  onChange,
}: {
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
              className={`flex items-center justify-between gap-2 border-l-2 px-2 ${checked || marked === name ? 'border-accent bg-panel' : 'border-transparent'}`}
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
              {(!checked || color) && (
                <span
                  role="img"
                  aria-label={checked ? `${name} color, ${color}` : `${name} is muted`}
                  className="size-5 shrink-0 rounded-xs border border-swatch-edge bg-muted"
                  style={checked ? { backgroundColor: color } : undefined}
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

/** Shows the bar highlight and its rendered theme color. @throws Never. */
export function BarHighlight({
  chart,
  names,
  color,
  onChange,
}: {
  chart: ChartSpec;
  names: string[];
  color: string | undefined;
  onChange(name: string): void;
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
      <Field label="Highlight color">
        <span className="type-body flex items-center gap-2 text-muted">
          {color && (
            <span
              aria-hidden="true"
              className="size-5 rounded-xs border border-swatch-edge"
              style={{ backgroundColor: color }}
            />
          )}
          Theme highlight
        </span>
      </Field>
      <p className="type-caption text-muted">The highlight uses the theme’s color for now.</p>
    </>
  );
}

/** Switches between normal colors and the chart's highlight controls. @throws Never. */
export function ColorModeControls({
  chart,
  operations,
  names,
  colors,
  bar,
  onChange,
  children,
}: {
  chart: ChartSpec;
  operations: readonly OperationName[];
  names: string[];
  colors: Map<string, string> | undefined;
  bar: boolean;
  onChange(values: string[]): void;
  children: ReactNode;
}) {
  const highlighted = highlightOf(chart);
  const canHighlight = operations.includes('colors.setHighlight') && names.length > 0;
  const modeControl = (
    <div className="w-full [&>div]:flex [&>div>label]:grow [&>div>label]:justify-center">
      <Segmented
        label={bar ? 'Color by' : 'Color mode'}
        options={[
          { value: 'normal', label: bar ? 'Bars' : 'Series' },
          { value: 'highlight', label: 'Highlight' },
        ]}
        value={colorModeOf(chart) === 'highlight' ? 'highlight' : 'normal'}
        onChange={(mode) => onChange(mode === 'highlight' ? names.slice(0, 1) : [])}
      />
    </div>
  );
  return (
    <>
      {canHighlight && (bar ? <Field label="Color by">{modeControl}</Field> : modeControl)}
      {canHighlight && highlighted.length ? (
        bar ? (
          <BarHighlight
            chart={chart}
            names={names}
            color={colors?.get(highlighted[0] ?? '')}
            onChange={(name) => onChange([name])}
          />
        ) : (
          <HighlightRows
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
