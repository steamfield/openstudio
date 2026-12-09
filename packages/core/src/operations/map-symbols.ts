/**
 * `map.setSymbols` (RFC 08): where a symbol map's points stand, which column sizes and colors
 * them, their radius range, opacity and shape. One call is one undo step, labelled by its first
 * setting in the order place, sizeField, radius, color, opacity, shape. `operations/map.ts` lists
 * it with the other map operations.
 */
import type { GeoMapPointsLayer, GeoMapSpec } from '@opendata-ai/openchart-core';
import {
  numericCoordinates,
  placedSymbols,
  type SymbolColumn,
  symbolColumns,
} from '../chart-types/symbol-map';
import { fieldType } from '../document';
import { coordinateColumns } from '../geography/data-checks/coordinate-checks';
import { featureIndex } from '../geography/feature-index';
import { suggestMatchColumns } from '../geography/match';
import { isSymbolMap, keyedOnRegions } from '../geography/predicates';
import type { GeographyMatch, GeographyRef } from '../geography/types';
import { prepareProject, type StudioProject } from '../project';
import { mapOf } from '../spec-kind';
import { callInput, defineOperation } from './define';
import { noSuchColumn, notASymbolMap, notLoaded } from './map-input';
import { readSymbolsInput, type SetSymbolsInput } from './map-symbols-input';
import { withRowIdentity } from './row-identity';
import { type AnyOperationDef, type OperationContext, OperationRefusedError } from './types';

const NO_PLACE_COLUMN =
  'This table has no column of places to put symbols on regions. Add a column of place names or codes in Data.';
const NO_COORDINATE_COLUMNS =
  'This table has no Latitude and Longitude columns (or Lat and Lon). Add them in Data to place symbols by coordinates.';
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
 * The columns symbols on regions match places on: the ones the set suggests, else the first text
 * column that is not a coordinate.
 * @throws {OperationRefusedError} When the set is not loaded or the table has no such column.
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
  const text = candidates.find(({ numeric }) => !numeric);
  if (suggested.length) return suggested;
  if (text) return [text.field];
  throw new OperationRefusedError(NO_PLACE_COLUMN);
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
 * The match symbols on regions use: the author's, kept while the symbols stood by coordinates,
 * when the table still has its place columns; else the columns the set suggests, with the
 * author's assignments and ignored places kept.
 * @throws {OperationRefusedError} When the set is not loaded or the table has no place column.
 */
function regionMatch(
  map: GeoMapSpec,
  geography: GeographyRef,
  context: OperationContext,
): GeographyMatch {
  const kept = geography.match;
  const available = symbolColumns(map).map(({ field }) => field);
  if (kept?.columns.every((column) => available.includes(column))) return kept;
  return { ...kept, columns: regionColumns(map, geography, context) };
}

/**
 * The project with its symbols placed as asked; the same project when they already stand there.
 * Moving to coordinates keeps the match, unread, so moving back to regions reuses it.
 * @throws {OperationRefusedError} When the table lacks what the placement needs, or the set it
 * matches places on is not loaded.
 */
function placed(
  project: StudioProject,
  place: 'coordinates' | 'regions',
  context: OperationContext,
): StudioProject {
  const { map, points } = requireSymbols(project);
  if (keyedOnRegions(map) === (place === 'regions')) return project;
  const geography = project.geography;
  if (!geography) throw new OperationRefusedError(NO_GEOGRAPHY);
  if (place === 'regions') {
    const match = regionMatch(map, geography, context);
    const spec = { ...map, ...placedSymbols(map, points, undefined) };
    return { ...project, spec, geography: { ...geography, match } };
  }
  const coordinates = numericCoordinates(symbolColumns(map));
  if (!coordinates) throw new OperationRefusedError(coordinatesRefusal(symbolColumns(map)));
  // Off regions the rows lose `Region id` as their key, so they need an identity of their own.
  const keyed = withRowIdentity(project, context);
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
 * `points` sized by `field`, keeping the radius range, or at one size for null.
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
  const scale = size?.scale ? { scale: size.scale } : {};
  return { ...rest, size: { field, type: 'quantitative' as const, ...scale } };
}

/** @throws {OperationRefusedError} When the symbols are all one size. */
function withRadius(points: GeoMapPointsLayer, range: [number, number]): GeoMapPointsLayer {
  if (!points.size)
    throw new OperationRefusedError(
      'Symbols are all one size, so they have no radius range. Size them by a number column first.',
    );
  return { ...points, size: { ...points.size, scale: { ...points.size.scale, range } } };
}

/**
 * `points` colored as asked: one color, or by a column, a number column on a palette. OpenChart
 * 9.14 has no constant point color: with no color column every point takes the theme's first
 * categorical color, so one color is the column cleared.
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
    return { ...rest, color: { field, type: 'quantitative', ...scale } };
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
  requireSymbols(project);
  const placedProject = input.place ? placed(project, input.place, context) : project;
  const { map, points } = requireSymbols(placedProject);
  const spec = { ...map, points: restyled(map, points, input) };
  return prepareProject({ ...placedProject, spec }, placedProject.recipe);
}

/** The undo label: the first setting the call names, in the order the controls list them. */
function symbolsLabel(input: SetSymbolsInput): string {
  const { place, sizeField, radius, color, opacity, shape } = input;
  if (place)
    return place === 'regions' ? 'Place symbols on regions' : 'Place symbols by coordinates';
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
