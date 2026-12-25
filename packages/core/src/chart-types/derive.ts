/** Identifies chart types with one ordered decision table. */

import type { ChartTypeId } from '../chart-type';
import { isSymbolMap, keyedOnRegions } from '../geography/predicates';
import { mapOf, type SupportedSpec } from '../spec-kind';
import { chartShape } from './shape';
import type { ChartShape } from './types';

/** The first chart type whose shape rule holds, or custom when no row applies. */
export function typeOfShape(shape: ChartShape): ChartTypeId {
  if (shape.kind === 'table') return 'table';
  if (shape.kind === 'map') return 'map';
  if (shape.mark === 'bar') {
    const overlaid = shape.series && shape.overlaid;
    if (shape.orientation === 'horizontal') {
      if (shape.facet === 'column') return 'split-bars';
      if (overlaid) return 'custom';
      if (shape.series) return shape.stacked ? 'stacked-bar' : 'grouped-bar';
      return 'bar';
    }
    if (shape.orientation !== 'vertical' || shape.facet === 'column' || overlaid) return 'custom';
    if (shape.series) return shape.stacked ? 'stacked-column' : 'grouped-column';
    return 'column';
  }
  if (shape.mark === 'area') return shape.series && shape.stacked ? 'stacked-area' : 'area';
  if (
    shape.mark === 'line' ||
    shape.mark === 'lollipop' ||
    shape.mark === 'range' ||
    shape.mark === 'histogram'
  )
    return shape.mark;
  if (shape.mark === 'point' || shape.mark === 'circle' || shape.mark === 'beeswarm')
    return shape.categoryAxis ? 'dot' : 'point';
  if (shape.mark === 'arc' && shape.halfSweep && shape.hole) return 'election-donut';
  if (shape.mark === 'arc' && shape.fullSweep) return shape.hole ? 'donut' : 'pie';
  return 'custom';
}

/**
 * A map's type: a symbol map when its points are placed by coordinates or on matched regions and
 * it colors no regions, a choropleth when it is keyed on matched regions and draws no points
 * layer, and otherwise the plain map an imported or hand-written spec is.
 */
function mapType(spec: SupportedSpec): ChartTypeId {
  if (isSymbolMap(spec)) return 'symbolMap';
  return keyedOnRegions(spec) && !mapOf(spec)?.points ? 'choropleth' : 'map';
}

/** Derives a chart type from its spec; unfamiliar shapes become custom charts. */
export function deriveType(spec: SupportedSpec): ChartTypeId {
  const shape = chartShape(spec);
  return shape.kind === 'map' ? mapType(spec) : typeOfShape(shape);
}
