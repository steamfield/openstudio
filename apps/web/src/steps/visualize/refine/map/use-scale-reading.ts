/**
 * The Color section's reading of a choropleth's color scale, worked out once per spec and shared
 * by the section's head and its controls: the scale as the spec writes it, the measure's values,
 * the breaks OpenChart draws, how many steps they cut and the rows off the map they are cut from.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { type ColorScaleModel, readColorScale } from '@openstudio/core/geography/color-scale';
import { colorMeasureValues } from '@openstudio/core/geography/colored-rows';
import { useEffect, useMemo } from 'react';
import { drawnBreaks, offMapRowsCut } from './scale-reading';

/** What {@link useScaleReading} reads off a map. */
export interface ScaleReading {
  /** The scale as the spec writes it, which controls and summary show; undefined for text. */
  asked: ColorScaleModel | undefined;
  /**
   * The steps the drawn breaks cut on a scale split by equal ranges or counts, which a midpoint
   * split or an older map's rounded equal ranges can make differ from the steps asked for; only
   * the caption states it. Undefined for continuous and custom scales and when nothing is drawn.
   */
  drawnSteps: number | undefined;
  /** The measure's values in the rows the map colors (rows with a region). */
  values: number[];
  /** The breaks OpenChart draws, ascending; none for a continuous scale. */
  breaks: number[];
  /** Rows the map does not color that OpenChart still cuts the steps from (`offMapRowsCut`). */
  offMapRows: number;
}

/** The steps `breaks` cut for `model`, where the split is OpenChart's to draw. */
function stepsDrawn(model: ColorScaleModel | undefined, breaks: readonly number[]) {
  if (!model || model.mode === 'continuous' || model.method === 'custom' || breaks.length === 0)
    return undefined;
  return breaks.length + 1;
}

/**
 * Reads `map`'s scale. When OpenChart cannot compile the channel there are no drawn breaks, which
 * the preview reports in its own words; the cause is logged once.
 */
export function useScaleReading(map: GeoMapSpec): ScaleReading {
  const reading = useMemo(() => {
    const asked = readColorScale(map);
    const values = colorMeasureValues(map);
    const offMapRows = offMapRowsCut(map, values);
    try {
      const breaks = asked ? drawnBreaks(map, asked) : [];
      return { asked, drawnSteps: stepsDrawn(asked, breaks), values, breaks, offMapRows };
    } catch (cause) {
      return { asked, drawnSteps: undefined, values, breaks: [] as number[], offMapRows, cause };
    }
  }, [map]);
  useEffect(() => {
    if ('cause' in reading)
      console.error('Refine could not read the color steps the map draws.', reading.cause);
  }, [reading]);
  return reading;
}
