/**
 * Operations that put an author's own boundary file on a map (RFC 08, phase 5): `map.uploadGeography`
 * stores the uploaded shapes in the project and matches the rows to them, and `map.setRegionNames`
 * changes which field of those shapes names each region. The registry lists
 * `mapUploadOperations`. Neither is an assistant or MCP tool: an agent has no file to upload, and
 * region names are chosen against the file in the dialog.
 */
import type { GeoMapProjection } from '@opendata-ai/openchart-core';
import { CHART_TYPE_LABELS } from '../chart-type';
import { ImportRefusedError } from '../errors';
import {
  displayNameField,
  isConstantField,
  regionFields,
  regionValue,
  shapeItems,
  storedRegionFields,
  withRegionIds,
} from '../geography/uploaded-shapes';
import { cut, orList } from '../geography/wording';
import { prepareProject, type StudioProject, serializeProject } from '../project';
import { isPlainObject } from '../project-format/fields';
import { mapOf } from '../spec-kind';
import { callInput, defineOperation, readOneOf, readOptional, readString } from './define';
import {
  buildUploadedMap,
  isMapOfType,
  movedToUpload,
  type UploadedGeo,
  type UploadMapType,
} from './map-upload-build';
import {
  type AnyOperationDef,
  type NoticedProject,
  OperationInputError,
  OperationRefusedError,
} from './types';

export { type UploadMapType, uploadPlaceColumns } from './map-upload-build';

/** The projections the upload dialog guesses, one of which it sends. */
const UPLOAD_PROJECTIONS = ['equalEarth', 'albersUsa', 'conicEqualArea'] as const;

/**
 * What the upload dialog sends to `map.uploadGeography`.
 *
 * The project it leaves: `spec.geo.features` is `features` with each shape's `id` written from
 * `idField` and only `idField` and one display-name field kept of its properties (a TopoJSON
 * keeps only `objectKey`'s object); `geo.objectKey` is `objectKey` (absent for GeoJSON),
 * `geo.idField` is `idField`, and `geo.projection` is `projection`; `geography.source` is
 * `{ kind: 'embedded', name }`, which `withoutBundledGeometry` never strips, so the shapes are
 * saved in the project. A chart that is not a map of `type` becomes one, built as
 * `chartType.choose` builds it, in one undo step. A map of `type` keeps the hand matches
 * (`assign`) whose ids the new shapes still have, drops the rest with a notice naming them, and
 * keeps `ignore`.
 */
export interface UploadGeographyCall {
  /** The map type to make, or the type of the map being moved onto the upload. */
  type: UploadMapType;
  /** The file name without its extension, saved as `geography.source.name` ("Map of"). */
  name: string;
  /** The parsed GeoJSON or TopoJSON, exactly as `readUploadedBoundaries` returned it. */
  features: unknown;
  /** The TopoJSON object the author chose; absent for GeoJSON. */
  objectKey?: string;
  /** The property that names each region, which rows match by name or code. */
  idField: string;
  /** The projection the reader guessed from the coordinates. */
  projection?: Extract<GeoMapProjection, (typeof UPLOAD_PROJECTIONS)[number]>;
}

/** What the Geography section's "Region names" select sends to `map.setRegionNames`. */
export interface SetRegionNamesCall {
  /** A field the stored shapes carry; a constant one is refused. */
  field: string;
}

/**
 * The call, checked.
 * @throws {OperationInputError} Naming the field that is missing or of the wrong kind.
 */
function readUploadCall(input: unknown): UploadGeographyCall {
  const features = isPlainObject(input) ? input.features : undefined;
  if (!isPlainObject(features))
    throw new OperationInputError('“features” must be GeoJSON or TopoJSON boundaries.');
  const objectKey = readOptional(input, 'objectKey', readString);
  const projection = readOptional(input, 'projection', (value, field) =>
    readOneOf(value, field, UPLOAD_PROJECTIONS),
  );
  return {
    type: readOneOf(input, 'type', ['choropleth', 'symbolMap']),
    name: readString(input, 'name'),
    features,
    idField: readString(input, 'idField'),
    ...(objectKey === undefined ? {} : { objectKey }),
    ...(projection === undefined ? {} : { projection }),
  };
}

/**
 * The shapes as stored: ids written from `idField`, the other fields stripped.
 * @throws {OperationRefusedError} When the chosen set has no shapes, none has the field, or every
 * shape gives it the same value.
 */
function storedGeo(call: UploadGeographyCall): UploadedGeo {
  const { features, objectKey, idField, projection } = call;
  const items = shapeItems(features, objectKey);
  if (items.length === 0)
    throw new OperationRefusedError(
      objectKey === undefined
        ? 'These boundaries have no shapes. Choose another file.'
        : `The “${cut(objectKey, 40)}” boundaries have no shapes. Choose another set.`,
    );
  if (!items.some((item) => regionValue(item, idField) !== undefined))
    throw new OperationRefusedError(
      `No shape has a “${cut(idField, 40)}” field. Choose ${orList(regionFields(items))}.`,
    );
  if (isConstantField(items, idField))
    throw new OperationRefusedError(sameEverywhere(idField, regionFields(items)));
  const name = displayNameField(items, idField);
  const kept = name === undefined ? [idField] : [idField, name];
  return {
    features: withRegionIds(features, objectKey, idField, kept),
    idField,
    ...(objectKey === undefined ? {} : { objectKey }),
    ...(projection === undefined ? {} : { projection }),
  };
}

function sameEverywhere(field: string, fields: readonly string[]): string {
  const others = fields.filter((other) => other !== field);
  const choose = others.length ? ` Choose ${orList(others)}.` : '';
  return `Every shape has the same ${cut(field, 40)}, so rows could not tell the regions apart.${choose}`;
}

/**
 * Refuses a project that would be too large to save, at the change rather than at the next save.
 * @throws {OperationRefusedError} With the project-too-large sentence.
 */
function checkSavable(project: StudioProject): void {
  try {
    serializeProject(project);
  } catch (cause) {
    if (!(cause instanceof ImportRefusedError)) throw cause;
    throw new OperationRefusedError(cause.message, { cause });
  }
}

/** @throws {OperationRefusedError} As `storedGeo`, a build or `checkSavable` refuses. */
function uploadGeography(
  project: StudioProject,
  call: UploadGeographyCall,
  context: Parameters<typeof buildUploadedMap>[4],
): StudioProject | NoticedProject {
  const geo = storedGeo(call);
  const source = { kind: 'embedded', name: call.name } as const;
  const result = isMapOfType(project, call.type)
    ? movedToUpload(project, call.type, source, geo)
    : buildUploadedMap(project, call.type, source, { name: call.name, geo, keyParts: 1 }, context);
  checkSavable('project' in result ? result.project : result);
  return result;
}

/** Each old region id's new id on the same shape, for ids that name exactly one shape. */
function renamedIds(items: readonly Record<string, unknown>[], from: string, to: string) {
  const renamed = new Map<string, string | undefined>();
  for (const item of items) {
    const old = regionValue(item, from);
    if (old === undefined) continue;
    renamed.set(old, renamed.has(old) ? undefined : regionValue(item, to));
  }
  return renamed;
}

/** @throws {OperationRefusedError} On a map not on uploaded shapes, or a field it cannot use. */
function setRegionNames(project: StudioProject, { field }: SetRegionNamesCall): StudioProject {
  const map = mapOf(project.spec);
  const geography = project.geography;
  if (!map || geography?.source.kind !== 'embedded')
    throw new OperationRefusedError(
      'Region names come from your own boundaries. Upload a boundary file to choose them.',
    );
  const { features, objectKey, idField = 'id' } = map.geo;
  const items = shapeItems(features, objectKey);
  const fields = storedRegionFields(items, idField);
  if (!fields.includes(field))
    throw new OperationRefusedError(
      `Your boundaries have no “${cut(field, 40)}” field. Choose ${orList(fields)}.`,
    );
  if (isConstantField(items, field)) throw new OperationRefusedError(sameEverywhere(field, fields));
  if (field === idField) return project;
  const renamed = renamedIds(items, idField, field);
  const assign = Object.entries(geography.match?.assign ?? {}).flatMap(([place, id]) => {
    const next = renamed.get(id);
    return next === undefined ? [] : [[place, next] as const];
  });
  const { assign: _assign, ...rest } = geography.match ?? { columns: [] };
  const match = assign.length ? { ...rest, assign: Object.fromEntries(assign) } : rest;
  const geo = { ...map.geo, features: withRegionIds(features, objectKey, field), idField: field };
  const moved = { ...project, spec: { ...map, geo }, geography: { ...geography, match } };
  return prepareProject(moved, project.recipe);
}

/**
 * `map.uploadGeography`. Labels: "Change chart type to Choropleth map" (or Symbol map) when the
 * chart becomes a map of that type, "Change the map to {name}" when a map of that type moves.
 * @throws {OperationInputError} When the call is not a type, a name, boundaries and a field.
 * @throws {OperationRefusedError} When the shapes cannot name regions, the table cannot make the
 * map, or the project would pass the 20 MB limit.
 */
export const uploadGeographyOperation = defineOperation({
  name: 'map.uploadGeography',
  callInput: callInput<UploadGeographyCall>(),
  parse: readUploadCall,
  label: ({ name, type }: UploadGeographyCall, before) =>
    isMapOfType(before, type)
      ? `Change the map to ${cut(name, 40)}`
      : `Change chart type to ${CHART_TYPE_LABELS[type]}`,
  run: uploadGeography,
}) satisfies AnyOperationDef;

/**
 * `map.setRegionNames`. Label: "Match regions by their {field} field".
 * @throws {OperationInputError} When `field` is not text.
 * @throws {OperationRefusedError} On a map not on uploaded shapes, or a field the shapes lack or
 * share one value of.
 */
export const setRegionNamesOperation = defineOperation({
  name: 'map.setRegionNames',
  callInput: callInput<SetRegionNamesCall>(),
  parse: (input): SetRegionNamesCall => ({ field: readString(input, 'field') }),
  label: ({ field }: SetRegionNamesCall) => `Match regions by their ${cut(field, 40)} field`,
  run: setRegionNames,
}) satisfies AnyOperationDef;

/** The upload operations, in registry order. */
export const mapUploadOperations = [
  uploadGeographyOperation,
  setRegionNamesOperation,
] as const satisfies readonly AnyOperationDef[];
