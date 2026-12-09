/**
 * Questions about a map that the reference, index, prepare, publish and type modules all ask: is
 * it keyed on matched regions, is it a symbol map, and are its boundaries the saved placeholder.
 * Pure. Kept apart from those modules, and free of `project-format/`, so none of them has to
 * import another to ask.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { mapOf, type SupportedSpec } from '../spec-kind';
import { REGION_KEY_FIELD, type UNATTACHED_TOPOLOGY } from './types';

/** The object `UNATTACHED_TOPOLOGY` holds, which marks a saved map's missing boundaries. */
const UNATTACHED_OBJECT: keyof typeof UNATTACHED_TOPOLOGY.objects = 'unattached';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** True when the map's points stand at the centers of the regions their rows matched. */
function pointsOnRegions(map: GeoMapSpec): boolean {
  return map.points?.feature?.field === REGION_KEY_FIELD;
}

/**
 * True when `spec` is a map joined to its regions on `Region id`: a choropleth keyed on it, or a
 * symbol map whose points stand on it. Only such a map gets the column written, and every place
 * that hides the column from authors and readers asks this same question.
 */
export function keyedOnRegions(spec: SupportedSpec): boolean {
  const map = mapOf(spec);
  return map !== null && (map.encoding.key?.field === REGION_KEY_FIELD || pointsOnRegions(map));
}

/**
 * True when `spec` is a symbol map: a map with no region color whose points are placed by a
 * latitude and a longitude column, or on the regions their places matched.
 */
export function isSymbolMap(spec: SupportedSpec): boolean {
  const map = mapOf(spec);
  if (!map?.points || map.encoding.color) return false;
  if (map.points.feature) return pointsOnRegions(map);
  return map.points.latitude !== undefined && map.points.longitude !== undefined;
}

/**
 * True when a symbol map's points draw the map's own rows, row for row by the map's key, so
 * preparing writes the same rows to both. A hand-written map whose points carry rows of their own
 * (a basemap with no key, or points from another table) keeps them. Empty point rows on a keyed
 * symbol map are the saved form of shared rows: the file carries the table once, and OpenChart
 * refuses a points layer with no `data` at all.
 */
export function pointsShareMapRows(spec: SupportedSpec): boolean {
  const map = mapOf(spec);
  const key = map?.encoding.key?.field;
  if (!map?.points || key === undefined || !isSymbolMap(map)) return false;
  const { data } = map;
  const pointRows = map.points.data;
  if (pointRows.length === 0) return true;
  return (
    pointRows.length === data.length &&
    pointRows.every((row, position) => row[key] === data[position]?.[key])
  );
}

/** True when `features` is the saved placeholder `UNATTACHED_TOPOLOGY` rather than real boundaries. */
export function isUnattached(features: unknown): boolean {
  return (
    isRecord(features) &&
    isRecord(features.objects) &&
    Object.hasOwn(features.objects, UNATTACHED_OBJECT)
  );
}
