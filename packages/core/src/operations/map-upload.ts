/**
 * Operations that put an author's own boundary file on a map (RFC 08, phase 5): `map.uploadGeography`
 * stores the uploaded shapes in the project and matches the rows to them, and `map.setRegionNames`
 * changes which field of those shapes names each region. The registry lists
 * `mapUploadOperations`; an operation joins that list when it is built, and nowhere else.
 *
 * Neither is built yet: both definitions below are the contract, and both refuse every call.
 */
import { CHART_TYPE_LABELS } from '../chart-type';
import { cut } from '../geography/wording';
import { callInput, defineOperation } from './define';
import { type AnyOperationDef, OperationRefusedError } from './types';

/** The map types an upload can make or keep. */
export type UploadMapType = 'choropleth' | 'symbolMap';

/**
 * What the upload dialog sends to `map.uploadGeography`.
 *
 * The project it leaves: `spec.geo.features` is `features` as given, `geo.objectKey` is
 * `objectKey` (absent for GeoJSON), `geo.idField` is `idField`, and `geo.projection` is the
 * projection the reader guessed; `geography.source` is `{ kind: 'embedded', name }`, which
 * `withoutBundledGeometry` never strips, so the shapes are saved in the project. Region ids are the
 * `idField` values as text. A chart that is not a map becomes `type`, built as `chartType.choose`
 * builds it, in one undo step. A map already on uploaded shapes keeps the hand matches (`assign`)
 * whose ids the new shapes still have and drops the rest; `ignore` is kept.
 */
export interface UploadGeographyCall {
  /** The map type to make when the chart is not a map yet; a map keeps its own type. */
  type: UploadMapType;
  /** The file name without its extension, saved as `geography.source.name` ("Map of"). */
  name: string;
  /** The parsed GeoJSON or TopoJSON, exactly as `readUploadedBoundaries` returned it. */
  features: unknown;
  /** The TopoJSON object the author chose; absent for GeoJSON. */
  objectKey?: string;
  /** The property that names each region, which rows match by name or code. */
  idField: string;
}

/** What the Geography section's "Region names" select sends to `map.setRegionNames`. */
export interface SetRegionNamesCall {
  /** A property every shape of the uploaded set may carry; a constant one is refused. */
  field: string;
}

const NOT_BUILT = 'Uploading boundaries is not built yet. Choose one of the listed geographies.';

/** @throws {OperationRefusedError} Always, until the upload is built. */
function notBuilt(): never {
  throw new OperationRefusedError(NOT_BUILT);
}

/**
 * `map.uploadGeography`. Labels: "Change the map to {name}" on a map, "Change chart type to
 * Choropleth map" (or Symbol map) on any other chart.
 * @throws {OperationRefusedError} Always, until it is built.
 */
export const uploadGeographyOperation = defineOperation({
  name: 'map.uploadGeography',
  callInput: callInput<UploadGeographyCall>(),
  parse: notBuilt,
  label: ({ name, type }: UploadGeographyCall, before) =>
    before.geography
      ? `Change the map to ${cut(name, 40)}`
      : `Change chart type to ${CHART_TYPE_LABELS[type]}`,
  run: notBuilt,
}) satisfies AnyOperationDef;

/**
 * `map.setRegionNames`. Label: "Match regions by their {field} field".
 * @throws {OperationRefusedError} Always, until it is built.
 */
export const setRegionNamesOperation = defineOperation({
  name: 'map.setRegionNames',
  callInput: callInput<SetRegionNamesCall>(),
  parse: notBuilt,
  label: ({ field }: SetRegionNamesCall) => `Match regions by their ${cut(field, 40)} field`,
  run: notBuilt,
}) satisfies AnyOperationDef;

/** The upload operations that are built, in registry order. Empty until they are built. */
export const mapUploadOperations = [] as const satisfies readonly AnyOperationDef[];
