import type { OperationName } from '../../operations/types';
import type { ToolSpecs } from '../json-schema';
import { annotationToolSpecs } from './annotation';
import { axisToolSpecs } from './axis';
import { barsToolSpecs } from './bars';
import { chartTypeToolSpecs } from './chart-type';
import { colorsToolSpecs } from './colors';
import { columnsToolSpecs } from './columns';
import { dataToolSpecs } from './data';
import { documentToolSpecs } from './document';
import { labelsToolSpecs } from './labels';
import { layoutToolSpecs } from './layout';
import { legendToolSpecs } from './legend';
import { linesToolSpecs } from './lines';
import { mapToolSpecs } from './map';
import { mapMatchToolSpecs } from './map-match';
import { mapReaderToolSpecs } from './map-readers';
import { mapScaleToolSpecs } from './map-scale';
import { mapSymbolsToolSpecs } from './map-symbols';
import { markToolSpecs } from './mark';
import { recipeToolSpecs } from './recipe';
import { sequenceToolSpecs } from './sequence';
import { socialToolSpecs } from './social';
import { sortingToolSpecs } from './sorting';
import { tableToolSpecs } from './table';
import { tableColumnToolSpecs } from './table-column';
import { textToolSpecs } from './text';
import { themeToolSpecs } from './theme';
import { tooltipToolSpecs } from './tooltip';

/**
 * Registration index merging every area's tool specifications into the refine,
 * structure and social groups and the combined `TOOL_SPECS` map.
 */

function isOperationName(key: string): key is OperationName {
  return key.includes('.');
}

/**
 * Merges disjoint tool-spec maps into one map.
 * @throws {Error} Naming the operation when two files define the same operation.
 */
export function mergeToolSpecs(...files: readonly ToolSpecs[]): ToolSpecs {
  const merged: ToolSpecs = {};
  for (const file of files) {
    for (const [key, spec] of Object.entries(file)) {
      if (spec === undefined) continue;
      if (!isOperationName(key)) throw new Error(`Invalid operation name "${key}" in tool specs.`);
      if (Object.hasOwn(merged, key))
        throw new Error(`Two tool spec files define "${key}". Remove the duplicate.`);
      merged[key] = spec;
    }
  }
  return merged;
}

/** Tool specifications for the refine group of operations. */
export const REFINE_GROUP: ToolSpecs = mergeToolSpecs(
  axisToolSpecs,
  barsToolSpecs,
  colorsToolSpecs,
  labelsToolSpecs,
  legendToolSpecs,
  linesToolSpecs,
  markToolSpecs,
  sortingToolSpecs,
  mapToolSpecs,
  mapMatchToolSpecs,
  mapScaleToolSpecs,
  mapSymbolsToolSpecs,
  mapReaderToolSpecs,
);

/** Tool specifications for the structure group of operations. */
export const STRUCTURE_GROUP: ToolSpecs = mergeToolSpecs(
  chartTypeToolSpecs,
  columnsToolSpecs,
  dataToolSpecs,
  recipeToolSpecs,
  tableToolSpecs,
  tableColumnToolSpecs,
  annotationToolSpecs,
  textToolSpecs,
  tooltipToolSpecs,
  layoutToolSpecs,
  sequenceToolSpecs,
  themeToolSpecs,
  documentToolSpecs,
);

/** Tool specifications for size-specific social layout operations, which each name their size. */
export const SOCIAL_GROUP: ToolSpecs = mergeToolSpecs(socialToolSpecs);

/** Every exposed operation's tool specification, merged across all area files. */
export const TOOL_SPECS: ToolSpecs = mergeToolSpecs(REFINE_GROUP, STRUCTURE_GROUP, SOCIAL_GROUP);
