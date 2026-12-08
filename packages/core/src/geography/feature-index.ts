/**
 * Builds the lookup the matcher reads from a map's boundaries. Pure. A place is found by its name,
 * a code or an alias, compared after the normalizing rules below, so those rules live only here.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { isPlainObject } from '../project-format/fields';
import type { FeatureIndex } from './types';

type Geo = GeoMapSpec['geo'];
type Properties = Record<string, unknown>;

/** One feature as the index reads it: its id and the properties enrich wrote, if any. */
interface FeatureRecord {
  id: string;
  properties: Properties;
}

/** The topology object `UNATTACHED_TOPOLOGY` uses, which marks boundaries that are not loaded. */
const UNATTACHED_OBJECT = 'unattached';
const DEFAULT_ID_FIELD = 'id';
const COMBINING_MARKS = /\p{M}/gu;
const NOT_LETTER_DIGIT_OR_SPACE = /[^\p{L}\p{N}\s]/gu;
const RUNS_OF_SPACE = /\s+/gu;
const ALL_DIGITS = /^\d+$/;
const LEADING_ZEROS = /^0+(?=\d)/;

/** Indexes built so far, per features object and then per object key and id field. */
const memo = new WeakMap<object, Map<string, FeatureIndex>>();

/** A name as compared: no diacritics or punctuation, lowercase, single spaces, trimmed. */
function nameKey(text: string): string {
  return text
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .replace(NOT_LETTER_DIGIT_OR_SPACE, '')
    .replace(RUNS_OF_SPACE, ' ')
    .trim();
}

/** A code as compared: lowercase, and an all-digit code as its number, so "06" equals "6". */
function codeKey(text: string): string {
  const code = text.trim().toLowerCase();
  return ALL_DIGITS.test(code) ? code.replace(LEADING_ZEROS, '') : code;
}

function textOf(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function textsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => textOf(item) ?? []);
}

/** The topology's geometries under `objectKey`, or under its first object when there is none. */
function topologyGeometries(features: Properties, objectKey: string | undefined): unknown[] {
  if (!isPlainObject(features.objects)) return [];
  const objects = features.objects;
  if (Object.hasOwn(objects, UNATTACHED_OBJECT)) return [];
  const object = objects[objectKey ?? Object.keys(objects)[0] ?? ''];
  if (!isPlainObject(object)) return [];
  return Array.isArray(object.geometries) ? object.geometries : [object];
}

/** The GeoJSON features of a FeatureCollection or a single Feature. */
function geoJsonFeatures(features: Properties): unknown[] {
  if (features.type === 'FeatureCollection' && Array.isArray(features.features))
    return features.features;
  return features.type === 'Feature' ? [features] : [];
}

/** Every feature with an id, in topology order, keeping the first of any repeated id. */
function featureRecords(geo: Geo): FeatureRecord[] {
  const { features } = geo;
  if (!isPlainObject(features)) return [];
  const idField = geo.idField ?? DEFAULT_ID_FIELD;
  const items =
    features.type === 'Topology'
      ? topologyGeometries(features, geo.objectKey)
      : geoJsonFeatures(features);
  const seen = new Set<string>();
  return items.flatMap((item) => {
    if (!isPlainObject(item)) return [];
    const properties = isPlainObject(item.properties) ? item.properties : {};
    const id = textOf(item.id) ?? textOf(properties[idField]);
    if (id === undefined || seen.has(id)) return [];
    seen.add(id);
    return [{ id, properties }];
  });
}

/** The codes a feature answers to: enriched codes, plus its id and id field for bare boundaries. */
function codesOf({ id, properties }: FeatureRecord, idField: string): string[] {
  const fallback = textOf(properties[idField]);
  return [...textsOf(properties.codes), id, ...(fallback === undefined ? [] : [fallback])];
}

function addTerm(terms: Map<string, number[]>, term: string, position: number): void {
  if (term === '') return;
  const positions = terms.get(term) ?? [];
  if (!positions.includes(position)) positions.push(position);
  terms.set(term, positions);
}

/** True when a feature's parent equals `parent` by name or by code. */
function parentMatches(featureParent: string | undefined, parent: string): boolean {
  if (featureParent === undefined) return false;
  const name = nameKey(parent);
  const code = codeKey(parent);
  return (
    (name !== '' && nameKey(featureParent) === name) ||
    (code !== '' && codeKey(featureParent) === code)
  );
}

function buildIndex(geo: Geo): FeatureIndex {
  const records = featureRecords(geo);
  const idField = geo.idField ?? DEFAULT_ID_FIELD;
  const names = new Map<string, number[]>();
  const codes = new Map<string, number[]>();
  records.forEach((record, position) => {
    const { name, aliases } = record.properties;
    for (const text of [textOf(name), ...textsOf(aliases)])
      if (text !== undefined) addTerm(names, nameKey(text), position);
    for (const code of codesOf(record, idField)) addTerm(codes, codeKey(code), position);
  });
  return {
    features: records.map(({ id, properties }) => ({ id, name: textOf(properties.name) ?? id })),
    lookup(place, parent) {
      const found = new Set([
        ...(names.get(nameKey(place)) ?? []),
        ...(codes.get(codeKey(place)) ?? []),
      ]);
      return [...found]
        .sort((a, b) => a - b)
        .map((position) => records[position])
        .filter(
          (record): record is FeatureRecord =>
            record !== undefined &&
            (parent === undefined || parentMatches(textOf(record.properties.parent), parent)),
        )
        .map(({ id }) => id);
    },
  };
}

/**
 * The lookup by name, code, alias and parent over `geo.features`, the same object for the same
 * features object. Reads enriched `RegionProperties`, and falls back to the feature id and
 * `properties[geo.idField]` for boundaries that were never enriched. A topology, a GeoJSON
 * FeatureCollection or Feature are read; `UNATTACHED_TOPOLOGY` and anything else match nothing.
 */
export function featureIndex(geo: Geo): FeatureIndex {
  const { features } = geo;
  if (!features || typeof features !== 'object') return buildIndex(geo);
  const variant = `${geo.objectKey ?? ''}\u0000${geo.idField ?? DEFAULT_ID_FIELD}`;
  const built = memo.get(features) ?? new Map<string, FeatureIndex>();
  memo.set(features, built);
  const cached = built.get(variant);
  if (cached) return cached;
  const index = buildIndex(geo);
  built.set(variant, index);
  return index;
}
