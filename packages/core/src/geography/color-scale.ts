/**
 * The color scale model Refine edits for a map (continuous or stepped, the step method, class
 * count, custom breaks and a diverging midpoint), read from and written to the spec's
 * `encoding.color.scale`. Pure.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';

/**
 * How a map's numeric measure maps to color. Continuous is a linear gradient; stepped equal uses
 * OpenChart's `quantize`, quantile its `quantile`, and custom its `threshold` with `breaks` as
 * the domain. `midpoint` sets the diverging palette's center (`domainMid`).
 */
export type ColorScaleModel =
  | { mode: 'continuous'; midpoint?: number }
  | { mode: 'stepped'; method: 'equal' | 'quantile'; classes: number; midpoint?: number }
  | { mode: 'stepped'; method: 'custom'; breaks: number[] };

/** The model behind `map`'s color scale, or undefined when the measure is text (no numeric scale). */
export function readColorScale(_map: GeoMapSpec): ColorScaleModel | undefined {
  throw new Error('not implemented: readColorScale');
}

/**
 * `map` with `encoding.color.scale` written from `model`, keeping the palette. Never mutates `map`.
 * Assumes a numeric measure and a model `map.setColorScale` has already checked.
 */
export function writeColorScale(_map: GeoMapSpec, _model: ColorScaleModel): GeoMapSpec {
  throw new Error('not implemented: writeColorScale');
}
