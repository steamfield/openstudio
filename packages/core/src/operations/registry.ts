import { altTextOperations } from './alt-text';
import { annotateOperations } from './annotate';
import { annotationUpdateOperations } from './annotation-update';
import { chartTypeOperations } from './chart-type';
import { columnOperations } from './columns';
import { dataOperations } from './data';
import { documentOperations } from './document';
import { layoutOperations } from './layout';
import { mapOperations } from './map';
import { mapReaderOperations } from './map-readers';
import { mapUploadOperations } from './map-upload';
import { publishOperations } from './publish';
import { recipeDeriveOperations } from './recipe-derive';
import { recipeFilterOperations } from './recipe-filter';
import { recipeStackOperations } from './recipe-stack';
import { recipeStepOperations } from './recipe-steps';
import { refineAxisScaleOperations } from './refine-axis-scale';
import { refineChartOperations } from './refine-chart';
import { refineColorOperations } from './refine-colors';
import { refineLegendLabelOperations } from './refine-legend-labels';
import { refineMarkOperations } from './refine-marks';
import { refineTableMapOperations } from './refine-table-map';
import { sequenceOperations } from './sequence';
import { socialLayoutOperations } from './social-layout';
import { sourceCellOperations } from './source-cells';
import { sourceColumnOperations } from './source-columns';
import { sourceLinkOperations } from './source-link';
import { sourceReadingOperations } from './source-reading';
import { sourceRowOperations } from './source-rows';
import { tableColumnOrderOperations } from './table-column-order';
import { tableColumnLayoutOperations } from './table-columns';
import { tableSettingsOperations } from './table-settings';
import { themeOperations } from './theme';
import { tooltipOperations } from './tooltip';
import type { AnyOperationDef, OperationName } from './types';

/**
 * The one registry of operations, keyed by name and built from every area
 * module's list. Areas add operations only through their own module, so this
 * file does not change when an operation is added.
 */

const AREA_OPERATIONS = [
  documentOperations,
  dataOperations,
  sourceCellOperations,
  sourceRowOperations,
  sourceColumnOperations,
  sourceReadingOperations,
  recipeFilterOperations,
  recipeStackOperations,
  recipeStepOperations,
  recipeDeriveOperations,
  chartTypeOperations,
  columnOperations,
  refineChartOperations,
  refineColorOperations,
  refineLegendLabelOperations,
  refineMarkOperations,
  refineAxisScaleOperations,
  refineTableMapOperations,
  mapOperations,
  mapUploadOperations,
  mapReaderOperations,
  tableColumnLayoutOperations,
  tableSettingsOperations,
  tableColumnOrderOperations,
  annotateOperations,
  altTextOperations,
  annotationUpdateOperations,
  tooltipOperations,
  sourceLinkOperations,
  layoutOperations,
  sequenceOperations,
  socialLayoutOperations,
  themeOperations,
  publishOperations,
] as const satisfies readonly (readonly AnyOperationDef[])[];

/** Every operation definition in `AREA_OPERATIONS`, with its literal name and call input. */
type KnownOperation = (typeof AREA_OPERATIONS)[number][number];

/**
 * A call to a known operation: its name and the input shape a control passes. Controls and
 * commands take this so a renamed operation or input field fails to compile. Files, the
 * assistant and the API send unknown input and use `OperationCall` with `applyOperation`.
 */
export type TypedOperationCall = {
  [D in KnownOperation as D['name']]: {
    name: D['name'];
    input: NonNullable<D['callInput']>;
  };
}[KnownOperation['name']];

/**
 * The record of `definitions` keyed by name.
 * @throws When two definitions share a name, which would make one unreachable.
 */
export function registryOf(
  definitions: readonly AnyOperationDef[],
): Readonly<Record<OperationName, AnyOperationDef>> {
  const byName: Record<OperationName, AnyOperationDef> = {};
  for (const definition of definitions) {
    if (Object.hasOwn(byName, definition.name))
      throw new Error(`Two operations are named "${definition.name}". Rename one of them.`);
    byName[definition.name] = definition;
  }
  return byName;
}

/** Every operation the app knows, by name. Look names up with `Object.hasOwn` first. */
export const operations: Readonly<Record<OperationName, AnyOperationDef>> = registryOf(
  AREA_OPERATIONS.flat(),
);
