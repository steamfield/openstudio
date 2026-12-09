/** Ordered gallery metadata joined with the chart families' behavior. */

import type { ChartTypeId } from '../chart-type';
import { barBehaviors } from './bars';
import { columnBehaviors } from './columns';
import { distributionBehaviors } from './distribution';
import { lineBehaviors } from './lines';
import { choroplethBehavior } from './maps';
import { CHART_TYPE_METADATA } from './metadata';
import { partBehaviors } from './parts';
import { pointBehaviors } from './points';
import { symbolMapBehavior } from './symbol-map';
import { tableBehaviors } from './table';
import type { ChartTypeBehavior, ChartTypeDef, GalleryTypeId } from './types';

export { GALLERY_GROUPS } from './metadata';

const BEHAVIORS: Record<GalleryTypeId, ChartTypeBehavior> = {
  ...barBehaviors,
  ...columnBehaviors,
  ...lineBehaviors,
  ...partBehaviors,
  ...distributionBehaviors,
  ...pointBehaviors,
  ...tableBehaviors,
  choropleth: choroplethBehavior,
  symbolMap: symbolMapBehavior,
};

/** Every gallery type in group and tile order, with its final role contracts. */
export const CHART_TYPES: readonly ChartTypeDef[] = CHART_TYPE_METADATA.map((meta) => ({
  ...meta,
  ...BEHAVIORS[meta.id],
}));

/** Returns a gallery definition, or undefined for map and custom charts. */
export function chartTypeDef(id: ChartTypeId): ChartTypeDef | undefined {
  return CHART_TYPES.find((def) => def.id === id);
}
