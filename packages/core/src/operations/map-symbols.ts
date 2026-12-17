/**
 * `map.setSymbols` (RFC 08): where a symbol map's points stand, which column sizes and colors
 * them, their radius range, opacity and shape. One call is one undo step, labelled by its first
 * setting in the order place, sizeField, radius, color, opacity, shape. `operations/map.ts` lists
 * it with the other map operations.
 */
import type { GeoMapPointsLayer, GeoMapSpec } from '@opendata-ai/openchart-core';
import {
  type Coordinates,
  numericCoordinates,
  placedSymbols,
  type SymbolColumn,
  symbolColumns,
} from '../chart-types/symbol-map';
import { symbolUnits } from '../chart-types/unit-defaults';
import { fieldType } from '../document';
import { coordinateColumns } from '../geography/data-checks/coordinate-checks';
import { featureIndex } from '../geography/feature-index';
import { matchRegions, suggestMatchColumns } from '../geography/match';
import {
  isSymbolMap,
  keyedOnRegions,
  pointColorChannel,
  pointsShareMapRows,
} from '../geography/predicates';
import { sizedPoints } from '../geography/symbol-sizes';
import type { GeographyMatch, GeographyRef } from '../geography/types';
import { prepareProject, type StudioProject } from '../project';
import { mapOf } from '../spec-kind';
import { callInput, defineOperation } from './define';
import { checkedCoordinates, coordinatesOf } from './map-coordinates';
import { noSuchColumn, notASymbolMap, notLoaded } from './map-input';
import { readSymbolsInput, type SetSymbolsInput } from './map-symbols-input';
import { withRowIdentity } from './row-identity';
import { type AnyOperationDef, type OperationContext, OperationRefusedError } from './types';

const NO_PLACE_COLUMN =
  'This table has no column of places to put symbols on regions. Add a column of place names or codes in Data.';
/** The refusal when no column's places match half the rows, so the author names the column. */
export const PLACE_COLUMN_QUESTION =
  'No column’s places match half the rows. Choose the column that holds each row’s place.';
const NO_COORDINATE_COLUMNS =
  'This table has no columns named Latitude and Longitude (or Lat and Lon). Choose the two number columns that hold them to place symbols by coordinates.';
const COORDINATES_ON_REGIONS =
  'Symbols stand at region centers, which read no latitude or longitude. Place them by coordinates with the two columns.';
const NO_GEOGRAPHY =
  'This map has no geography to put symbols on. Choose Symbol map to give it one.';
const SHAPE_PLURALS = {
  circle: 'circles',
  square: 'squares',
  diamond: 'diamonds',
  triangle: 'triangles',
  spike: 'spikes',
} as const;

/** A symbol map and its points layer. */
interface Symbols {
  map: GeoMapSpec;
  points: GeoMapPointsLayer;
}

/** @throws {OperationRefusedError} Naming what the chart is, when it is not a symbol map. */
function requireSymbols(project: StudioProject): Symbols {
  const map = mapOf(project.spec);
  if (!map?.points || !isSymbolMap(map)) throw new OperationRefusedError(notASymbolMap(project));
  return { map, points: map.points };
}

/**
 * The columns symbols on regions match places on: the ones the set suggests, when their places
 * match at least half the rows.
 * @throws {OperationRefusedError} When the set is not loaded, the table has no text column, or no
 * column's places match half the rows (then the author names the column).
 */
function regionColumns(map: GeoMapSpec, geography: GeographyRef, context: OperationContext) {
  const { source } = geography;
  let geo = map.geo;
  if (source.kind === 'bundled') {
    const loaded = context.geography?.(source.id);
    if (!loaded) throw new OperationRefusedError(notLoaded(source.id));
    geo = loaded.geo;
  }
  const columns = symbolColumns(map);
  const coordinates = Object.values(coordinateColumns(columns.map(({ field }) => field)) ?? {});
  const candidates = columns.filter(({ field }) => !coordinates.includes(field));
  const suggested = suggestMatchColumns(
    map.data,
    candidates.map(({ field }) => field),
    featureIndex(geo),
  );
  if (!candidates.some(({ numeric }) => !numeric)) throw new OperationRefusedError(NO_PLACE_COLUMN);
  const { keys } = matchRegions(map.data, { columns: suggested }, featureIndex(geo));
  const matched = keys.filter((key) => key !== null).length;
  if (suggested.length === 0 || matched * 2 < map.data.length)
    throw new OperationRefusedError(PLACE_COLUMN_QUESTION);
  return suggested;
}

/** The refusal for symbols placed by coordinates the table lacks or reads as text. */
function coordinatesRefusal(columns: readonly SymbolColumn[]): string {
  const found = coordinateColumns(columns.map(({ field }) => field));
  if (!found) return NO_COORDINATE_COLUMNS;
  const asText = [found.latitude, found.longitude].filter((field) =>
    columns.some((column) => column.field === field && !column.numeric),
  );
  return asText.length === 1
    ? `${asText[0]} is read as text. Read it as a number to place symbols by coordinates.`
    : `${asText.join(' and ')} are read as text. Read them as numbers to place symbols by coordinates.`;
}

/**
 * The match symbols on regions use: on `placeColumn` when the author named one; else the author's,
 * kept while the symbols stood by coordinates, when the table still has its place columns; else
 * the columns the set suggests. The author's assignments and ignored places are kept.
 * @throws {OperationRefusedError} When the named column is missing, the set is not loaded, or no
 * column fits.
 */
function regionMatch(
  map: GeoMapSpec,
  geography: GeographyRef,
  context: OperationContext,
  placeColumn: string | undefined,
): GeographyMatch {
  const kept = geography.match;
  if (placeColumn !== undefined) return { ...kept, columns: [columnOf(map, placeColumn).field] };
  const available = symbolColumns(map).map(({ field }) => field);
  if (kept?.columns.every((column) => available.includes(column))) return kept;
  return { ...kept, columns: regionColumns(map, geography, context) };
}

/**
 * The latitude and longitude columns the call names, each one it leaves out taken from where the
 * symbols stand now (or the columns named like them); undefined when it names neither.
 * @throws {OperationRefusedError} When the symbols stay on regions, a column is left unknown, or a
 * named column is missing, text or given for both.
 */
function askedCoordinates(map: GeoMapSpec, input: SetSymbolsInput): Coordinates | undefined {
  const { latitude, longitude } = input;
  if (latitude === undefined && longitude === undefined) return undefined;
  const toRegions = input.place === 'regions' || (input.place === undefined && keyedOnRegions(map));
  if (toRegions) throw new OperationRefusedError(COORDINATES_ON_REGIONS);
  const columns = symbolColumns(map);
  const current = coordinatesOf(map) ?? numericCoordinates(columns);
  const pair = {
    latitude: latitude ?? current?.latitude,
    longitude: longitude ?? current?.longitude,
  };
  if (pair.latitude === undefined || pair.longitude === undefined)
    throw new OperationRefusedError(NO_COORDINATE_COLUMNS);
  return checkedCoordinates(columns, { latitude: pair.latitude, longitude: pair.longitude });
}

/**
 * The project with its symbols placed as asked; the same project when they already stand there.
 * By coordinates the symbols read `asked`, else the columns they stand on, else the ones named
 * like latitude and longitude. Moving to coordinates keeps the match, unread, so moving back to
 * regions reuses it.
 * @throws {OperationRefusedError} When the table lacks what the placement needs, or the set it
 * matches places on is not loaded.
 */
function placed(
  project: StudioProject,
  place: 'coordinates' | 'regions',
  asked: Coordinates | undefined,
  context: OperationContext,
  placeColumn?: string,
): StudioProject {
  const { map, points } = requireSymbols(project);
  const onRegions = keyedOnRegions(map);
  if (onRegions === (place === 'regions') && asked === undefined && placeColumn === undefined)
    return project;
  const geography = project.geography;
  if (!geography) throw new OperationRefusedError(NO_GEOGRAPHY);
  if (place === 'regions') {
    const match = regionMatch(map, geography, context, placeColumn);
    const spec = { ...map, ...placedSymbols(map, points, undefined) };
    return { ...project, spec, geography: { ...geography, match } };
  }
  const coordinates = asked ?? numericCoordinates(symbolColumns(map));
  if (!coordinates) throw new OperationRefusedError(coordinatesRefusal(symbolColumns(map)));
  // Off regions the rows lose `Region id` as their key, so they need an identity of their own.
  const keyed = onRegions ? withRowIdentity(project, context) : project;
  const symbols = requireSymbols(keyed);
  const spec = { ...symbols.map, ...placedSymbols(symbols.map, symbols.points, coordinates) };
  return { ...keyed, spec };
}

/**
 * The column `field` of the map, checked to exist.
 * @throws {OperationRefusedError} Listing the columns there are, when it does not.
 */
function columnOf(map: GeoMapSpec, field: string): SymbolColumn {
  const columns = symbolColumns(map);
  const column = columns.find((candidate) => candidate.field === field);
  if (column) return column;
  throw new OperationRefusedError(
    noSuchColumn(
      field,
      columns.map((candidate) => candidate.field),
    ),
  );
}

/**
 * `points` sized by `field`, keeping the radius range, with the size domain OpenStudio keeps
 * (`sizedPoints`), or at one size for null.
 * @throws {OperationRefusedError} When the column is missing or not read as numbers.
 */
function sized(map: GeoMapSpec, points: GeoMapPointsLayer, field: string | null) {
  const { size, ...rest } = points;
  if (field === null) return rest;
  if (!columnOf(map, field).numeric) {
    const readAs = fieldType(map.data, field, map.fields) === 'date' ? 'dates' : 'text';
    throw new OperationRefusedError(
      `${field} is read as ${readAs}. Read it as a number to size by it.`,
    );
  }
  return sizedPoints(points, field);
}

/** @throws {OperationRefusedError} When the symbols are all one size. */
function withRadius(points: GeoMapPointsLayer, range: [number, number]): GeoMapPointsLayer {
  if (!points.size?.field)
    throw new OperationRefusedError(
      'Symbols are all one size, so they have no radius range. Size them by a number column first.',
    );
  return sizedPoints(points, points.size.field, range);
}

/**
 * `points` colored as asked: one color, or by a column, a number column on a palette. One color is
 * the column cleared: with no color column every point takes the theme's first categorical color.
 * OpenChart 9.15 also takes one chosen color (`{ value }`, tryopendata/openchart#195), which no
 * control writes yet.
 * @throws {OperationRefusedError} When the column is missing, or a palette is given for text.
 */
function colored(
  map: GeoMapSpec,
  points: GeoMapPointsLayer,
  color: NonNullable<SetSymbolsInput['color']>,
): GeoMapPointsLayer {
  const { color: _previous, ...rest } = points;
  if (color === 'one') return rest;
  const { field, palette } = color;
  if (columnOf(map, field).numeric) {
    const scale = palette === undefined ? {} : { scale: { scheme: palette } };
    const previous = pointColorChannel(points);
    const format = previous?.field === field ? previous.format : undefined;
    return { ...rest, color: { field, type: 'quantitative', ...scale, ...(format && { format }) } };
  }
  if (palette !== undefined)
    throw new OperationRefusedError(
      `${field} is a column of categories, and a palette colors numbers. Leave out the palette, or color by a number column.`,
    );
  return { ...rest, color: { field, type: 'nominal' } };
}

/** The points with every setting but `place` applied, in label order. */
function restyled(map: GeoMapSpec, points: GeoMapPointsLayer, input: SetSymbolsInput) {
  let next = points;
  if (input.sizeField !== undefined) next = sized(map, next, input.sizeField);
  if (input.radius) next = withRadius(next, input.radius);
  if (input.color) next = colored(map, next, input.color);
  if (input.opacity !== undefined) next = { ...next, opacity: input.opacity };
  if (input.shape) next = { ...next, shape: input.shape };
  return next;
}

/**
 * The project with the symbol settings `input` names changed, its rows prepared again.
 * @throws {OperationRefusedError} When the project is not a symbol map, or a setting cannot apply.
 */
function setSymbols(
  project: StudioProject,
  input: SetSymbolsInput,
  context: OperationContext,
): StudioProject {
  const { map: before } = requireSymbols(project);
  const asked = askedCoordinates(before, input);
  const place = input.place ?? (asked ? 'coordinates' : undefined);
  const placedProject = place ? placed(project, place, asked, context, input.placeColumn) : project;
  const { map, points } = requireSymbols(placedProject);
  const next = restyled(map, points, input);
  const changedField = input.sizeField !== undefined || input.color !== undefined;
  const spec = {
    ...map,
    points:
      changedField && pointsShareMapRows(map, placedProject.geography)
        ? symbolUnits(next, project.columns)
        : next,
  };
  return prepareProject({ ...placedProject, spec }, placedProject.recipe);
}

/** True when the call swaps the two columns the symbols stand on. */
function swapsCoordinates(input: SetSymbolsInput, before: StudioProject): boolean {
  const map = mapOf(before.spec);
  const current = map ? coordinatesOf(map) : undefined;
  return (
    current !== undefined &&
    input.latitude === current.longitude &&
    input.longitude === current.latitude
  );
}

/** The undo label: the first setting the call names, in the order the controls list them. */
function symbolsLabel(input: SetSymbolsInput, before: StudioProject): string {
  const { place, latitude, longitude, sizeField, radius, color, opacity, shape } = input;
  if (place)
    return place === 'regions' ? 'Place symbols on regions' : 'Place symbols by coordinates';
  if (swapsCoordinates(input, before)) return 'Swap latitude and longitude';
  if (latitude !== undefined) return `Read latitude from ${latitude}`;
  if (longitude !== undefined) return `Read longitude from ${longitude}`;
  if (sizeField !== undefined)
    return sizeField === null ? 'Give symbols one size' : `Size symbols by ${sizeField}`;
  if (radius) return `Set symbol radius to ${radius[0]} to ${radius[1]} px`;
  if (color) return color === 'one' ? 'Give symbols one color' : `Color symbols by ${color.field}`;
  if (opacity !== undefined) return `Set symbol opacity to ${Math.round(opacity * 100)}%`;
  return `Draw symbols as ${SHAPE_PLURALS[shape ?? 'circle']}`;
}

/**
 * `map.setSymbols`.
 * @throws {OperationInputError} For a setting that is missing, mistyped or out of range.
 * @throws {OperationRefusedError} When the project is not a symbol map or a setting cannot apply.
 */
export const setSymbolsOperation = defineOperation({
  name: 'map.setSymbols',
  callInput: callInput<SetSymbolsInput>(),
  parse: readSymbolsInput,
  label: symbolsLabel,
  run: setSymbols,
}) satisfies AnyOperationDef;
