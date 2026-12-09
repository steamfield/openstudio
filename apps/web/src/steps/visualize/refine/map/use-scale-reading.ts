/**
 * The Color section's reading of a choropleth's color scale, worked out once per spec and shared
 * by the section's head and its controls: the scale as the spec writes it, the scale as the map
 * draws it, the measure's values and the breaks OpenChart draws.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { type ColorScaleModel, readColorScale } from '@openstudio/core/geography/color-scale';
import { useEffect, useMemo } from 'react';
import { asDrawn } from './scale-choices';
import { drawnBreaks, measureValues } from './scale-reading';

/** What {@link useScaleReading} reads off a map. */
export interface ScaleReading {
  /** The scale as the spec writes it; undefined for a text measure. */
  asked: ColorScaleModel | undefined;
  /** The scale as the map draws it: the step count the drawn breaks cut. */
  drawn: ColorScaleModel | undefined;
  /** The measure's values in the rows the map draws. */
  values: number[];
  /** The breaks OpenChart draws, ascending; none for a continuous scale. */
  breaks: number[];
}

/**
 * Reads `map`'s scale. When OpenChart cannot compile the channel there are no drawn breaks, which
 * the preview reports in its own words; the cause is logged once.
 */
export function useScaleReading(map: GeoMapSpec): ScaleReading {
  const reading = useMemo(() => {
    const asked = readColorScale(map);
    const values = measureValues(map);
    try {
      const breaks = asked ? drawnBreaks(map, asked) : [];
      return { asked, drawn: asked && asDrawn(asked, breaks), values, breaks };
    } catch (cause) {
      return { asked, drawn: asked, values, breaks: [] as number[], cause };
    }
  }, [map]);
  useEffect(() => {
    if ('cause' in reading)
      console.error('Refine could not read the color steps the map draws.', reading.cause);
  }, [reading]);
  return reading;
}
