/**
 * The Color section's controls for a numeric measure: Scale (Continuous or Steps), how the steps
 * split and how many there are, the midpoint of a diverging palette with its check, the histogram
 * of values with the breaks the map draws, and a custom scale's break fields. Every value shown is
 * read from the spec's scale on each render.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import type { ColorScaleModel } from '@openstudio/core/geography/color-scale';
import type { MapDataIssue } from '@openstudio/core/geography/data-checks';
import { paletteName } from '@openstudio/core/refine/palettes';
import { type JSX, useEffect, useMemo } from 'react';
import { Field, NumberField, Segmented } from '../../../../ui';
import { BreakFields } from './BreakFields';
import { isDiverging, schemeOf } from './color-options';
import { DataCheckNotice } from './DataCheckNotice';
import { ScaleHistogram } from './ScaleHistogram';
import {
  inMode,
  MAX_STEPS,
  midpointOf,
  minimumSteps,
  type SplitMethod,
  splitBy,
  stepsOf,
  withMidpoint,
  withSteps,
} from './scale-choices';
import { drawnBreaks, histogramBins, median } from './scale-reading';
import { histogramSentences, midpointHelp } from './scale-wording';
import type { ColorEdits } from './use-color-edits';

/** Props for {@link ScaleControls}. */
export interface ScaleControlsProps {
  map: GeoMapSpec;
  /** The scale as `readColorScale` reads it from `map`. */
  model: ColorScaleModel;
  /** The measure's values in the rows the map draws. */
  values: readonly number[];
  /** The map's data checks; the midpoint check shows under the Midpoint field. */
  issues: readonly MapDataIssue[];
  edits: ColorEdits;
}

const SCALE_OPTIONS = [
  { value: 'continuous', label: 'Continuous' },
  { value: 'stepped', label: 'Steps' },
] as const;

const SPLIT_OPTIONS = [
  { value: 'equal', label: 'Equal ranges' },
  { value: 'quantile', label: 'Equal counts' },
  { value: 'custom', label: 'Custom' },
] as const;

/**
 * The breaks OpenChart draws for `model`, or none when it cannot compile the channel, which the
 * preview reports in its own words; the cause is logged once.
 */
function useDrawnBreaks(map: GeoMapSpec, model: ColorScaleModel) {
  const reading = useMemo(() => {
    try {
      return { breaks: drawnBreaks(map, model) };
    } catch (cause) {
      return { breaks: [] as number[], cause };
    }
  }, [map, model]);
  useEffect(() => {
    if ('cause' in reading)
      console.error('Refine could not read the color steps the map draws.', reading.cause);
  }, [reading]);
  return reading.breaks;
}

/** Steps' split and count, shown while the scale is stepped. */
function StepFields({ model, values, breaks, edits }: ScaleControlsProps & { breaks: number[] }) {
  if (model.mode !== 'stepped') return null;
  const method: SplitMethod = model.method;
  return (
    <>
      <Field label="Split by" layout="stack">
        <Segmented
          label="Split by"
          options={SPLIT_OPTIONS}
          value={method}
          fullWidth
          onChange={(next) => edits.changeScale(splitBy(model, next, values, breaks))}
        />
      </Field>
      <Field label="Steps">
        <div className="w-15">
          <NumberField
            label="Number of steps"
            value={stepsOf(model) ?? null}
            minValue={minimumSteps(method)}
            maxValue={MAX_STEPS}
            step={1}
            isRequired
            onChange={(steps) => {
              if (steps !== null && steps !== stepsOf(model))
                edits.changeScale(withSteps(model, steps, values));
            }}
          />
        </div>
      </Field>
    </>
  );
}

/** The Midpoint field, offered only where the operation takes one: a diverging palette, not custom. */
function MidpointField({ map, model, values, issues, edits }: ScaleControlsProps) {
  const scheme = schemeOf(map);
  const custom = model.mode === 'stepped' && model.method === 'custom';
  if (!isDiverging(scheme) || custom) return null;
  const outside = issues.find(({ code }) => code === 'midpoint-outside-data');
  return (
    <>
      <Field label="Midpoint" help={midpointHelp(paletteName(scheme))}>
        <div className="w-25">
          <NumberField
            label="Midpoint"
            value={midpointOf(model) ?? null}
            onChange={(midpoint) => edits.changeScale(withMidpoint(model, midpoint))}
          />
        </div>
      </Field>
      {outside && (
        <DataCheckNotice
          issue={outside}
          median={median(values)}
          onUseMedian={(middle) => edits.changeScale(withMidpoint(model, middle))}
        />
      )}
    </>
  );
}

/** The scale controls, histogram and break fields for a numeric measure. */
export function ScaleControls(props: ScaleControlsProps): JSX.Element {
  const { map, model, values, edits } = props;
  const breaks = useDrawnBreaks(map, model);
  const bins = useMemo(() => histogramBins(values), [values]);
  const custom = model.mode === 'stepped' && model.method === 'custom' ? model : undefined;
  return (
    <>
      <Field label="Scale">
        <Segmented
          label="Scale"
          options={SCALE_OPTIONS}
          value={model.mode}
          fullWidth
          onChange={(mode) => edits.changeScale(inMode(model, mode))}
        />
      </Field>
      <StepFields {...props} breaks={breaks} />
      <MidpointField {...props} />
      <ScaleHistogram
        bins={bins}
        breaks={breaks}
        midpoint={midpointOf(model)}
        sentences={histogramSentences(values, model, breaks)}
      />
      {custom && (
        <BreakFields
          applied={custom.breaks}
          draft={edits.breakDraft}
          onCommit={edits.commitBreaks}
        />
      )}
    </>
  );
}
