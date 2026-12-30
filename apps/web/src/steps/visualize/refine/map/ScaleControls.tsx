/**
 * The Color section's controls for a numeric measure: Scale (Continuous or Steps), how the steps
 * split and how many there are, the midpoint of a diverging palette with its check, the histogram
 * of values with the breaks the map draws, and a custom scale's break fields. Every value shown is
 * read from the spec's scale on each render; when OpenChart draws another number of steps, only the
 * caption says so, with Cut exact ranges for an older map's rounded equal ranges.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import type { ColorScaleModel } from '@openstudio/core/geography/color-scale';
import type { MapDataIssue } from '@openstudio/core/geography/data-checks';
import { paletteName } from '@openstudio/core/refine/palettes';
import { type JSX, useMemo } from 'react';
import { Button, Field, NumberField, Segmented } from '../../../../ui';
import { BreakFields } from './BreakFields';
import { isDiverging, schemeOf } from './color-options';
import { DataCheckNotice } from './DataCheckNotice';
import { ScaleHistogram } from './ScaleHistogram';
import {
  MAX_STEPS,
  midpointOf,
  minimumSteps,
  type SplitMethod,
  splitBy,
  stepsOf,
  takesMidpoint,
  withMidpoint,
  withSteps,
} from './scale-choices';
import { histogramBins, median } from './scale-reading';
import { histogramSentences, midpointHelp, midpointRemovedSentence } from './scale-wording';
import type { ColorEdits } from './use-color-edits';
import { legendFormatter } from './value-format';

/** Props for {@link ScaleControls}. */
export interface ScaleControlsProps {
  map: GeoMapSpec;
  /** The scale as the spec writes it (`useScaleReading`), which every control shows. */
  model: ColorScaleModel;
  /** The step count OpenChart draws, when it is not the count asked for; the caption states it. */
  drawnSteps?: number;
  /** The measure's values in the rows the map draws. */
  values: readonly number[];
  /** The breaks OpenChart draws, ascending; none for a continuous scale. */
  breaks: readonly number[];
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
 * The line for a split onto `next` from `model` that removes the midpoint the author set, or
 * undefined when the split keeps it or there was none.
 */
function removedMidpoint(model: ColorScaleModel, next: ColorScaleModel, method: SplitMethod) {
  const midpoint = midpointOf(model);
  if (midpoint === undefined || midpointOf(next) !== undefined) return undefined;
  const label = SPLIT_OPTIONS.find(({ value }) => value === method)?.label ?? method;
  return midpointRemovedSentence(label, midpoint);
}

/** Steps' split and count, shown while the scale is stepped. */
function StepFields({ model, values, breaks, edits }: ScaleControlsProps) {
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
          onChange={(split) => {
            const next = splitBy(model, split, values, breaks);
            edits.changeScale(next, removedMidpoint(model, next, split));
          }}
        />
      </Field>
      {edits.note && <output className="type-caption block text-ink-2">{edits.note}</output>}
      <Field label="Number of steps">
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

/**
 * The Midpoint field, offered only where the operation takes one: a diverging palette on a
 * continuous scale or equal counts.
 */
function MidpointField({ map, model, values, issues, edits }: ScaleControlsProps) {
  const scheme = schemeOf(map);
  if (!isDiverging(scheme) || !takesMidpoint(model)) return null;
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
  const { map, model, drawnSteps, values, breaks, edits } = props;
  const bins = useMemo(() => histogramBins(values), [values]);
  const format = map.encoding.color?.format;
  const formatValue = useMemo(() => legendFormatter(values, format), [values, format]);
  const custom = model.mode === 'stepped' && model.method === 'custom' ? model : undefined;
  // Applying the same equal ranges again writes them as exact breaks, which OpenChart draws in full.
  const rounded = model.mode === 'stepped' && model.method === 'equal' && drawnSteps !== undefined;
  return (
    <>
      <Field label="Scale">
        <Segmented
          label="Scale"
          options={SCALE_OPTIONS}
          value={model.mode}
          fullWidth
          onChange={(mode) =>
            mode === 'stepped'
              ? edits.change({ name: 'map.setColorScale', input: { mode } })
              : edits.changeScale({ mode, midpoint: midpointOf(model) })
          }
        />
      </Field>
      <StepFields {...props} />
      <MidpointField {...props} />
      <ScaleHistogram
        bins={bins}
        breaks={breaks}
        midpoint={midpointOf(model)}
        sentences={histogramSentences(values, model, breaks, { drawnSteps })}
        format={formatValue}
      />
      {rounded && (
        <div>
          <Button onPress={() => edits.changeScale(model)}>Cut exact ranges</Button>
        </div>
      )}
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
