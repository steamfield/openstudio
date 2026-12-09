/**
 * Builds the lookup the matcher reads from a map's boundaries. Pure. A place is found by its name,
 * a code or an alias, compared after the folding rules in `name-key.ts`.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { isPlainObject } from '../project-format/fields';
import { codeKey, nameKey } from './name-key';
import { keyedParentMatches, type NamedRecord, namedLookup, parentKeys } from './named-regions';
import { isUnattached } from './predicates';
import type { FeatureIndex } from './types';

export { nameKey } from './name-key';

type Geo = GeoMapSpec['geo'];
type Properties = Record<string, unknown>;

/**
 * One feature as the index reads it: the id rows are keyed to, the feature's own id when it has
 * one, and the properties enrich wrote, if any.
 */
interface FeatureRecord {
  id: string;
  featureId: string | undefined;
  properties: Properties;
}

const DEFAULT_ID_FIELD = 'id';

/** Indexes built so far, per features object and then per object key and id field. */
const memo = new WeakMap<object, Map<string, FeatureIndex>>();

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
  if (!isPlainObject(features.objects) || isUnattached(features)) return [];
  const objects = features.objects;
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

/**
 * The id OpenChart joins a row's key to: `properties[idField]` (else the feature id) for a custom
 * id field, the feature id for `'id'`. GeoJSON alone may carry its id as `properties.id`.
 */
function joinIdOf(
  item: Properties,
  properties: Properties,
  idField: string,
  geoJson: boolean,
): string | undefined {
  if (idField !== DEFAULT_ID_FIELD) return textOf(properties[idField]) ?? textOf(item.id);
  return textOf(item.id) ?? (geoJson ? textOf(properties.id) : undefined);
}

/** Every feature with an id, in topology order, keeping the first of any repeated id. */
function featureRecords(geo: Geo): FeatureRecord[] {
  const { features } = geo;
  if (!isPlainObject(features)) return [];
  const idField = geo.idField ?? DEFAULT_ID_FIELD;
  const geoJson = features.type !== 'Topology';
  const items = geoJson ? geoJsonFeatures(features) : topologyGeometries(features, geo.objectKey);
  const seen = new Set<string>();
  return items.flatMap((item) => {
    if (!isPlainObject(item)) return [];
    const properties = isPlainObject(item.properties) ? item.properties : {};
    const id = joinIdOf(item, properties, idField, geoJson);
    if (id === undefined || seen.has(id)) return [];
    seen.add(id);
    return [{ id, featureId: textOf(item.id), properties }];
  });
}

/**
 * The codes a feature answers to: enriched codes, plus its join id, its own id and its id field,
 * so boundaries that were never enriched still match by id.
 */
function codesOf({ id, featureId, properties }: FeatureRecord, idField: string): string[] {
  const fallbacks = [featureId, textOf(properties[idField])];
  return [...textsOf(properties.codes), id, ...fallbacks.filter((code) => code !== undefined)];
}

function addTerm(terms: Map<string, number[]>, term: string, position: number): void {
  if (term === '') return;
  const positions = terms.get(term) ?? [];
  if (!positions.includes(position)) positions.push(position);
  terms.set(term, positions);
}

/** Every term a feature's parent answers to: its `parent` id and its `parentTerms`. */
function parentTermsOf(properties: Properties): string[] {
  const parent = textOf(properties.parent);
  return [...(parent === undefined ? [] : [parent]), ...textsOf(properties.parentTerms)];
}

/** True when one of a feature's parent terms equals `parent` by name or by code. */
function parentMatches(terms: readonly string[], parent: string): boolean {
  return keyedParentMatches(terms.map(parentKeys), parentKeys(parent));
}

/** The exact keys a set that was never enriched names its regions by for readers. */
const PLAIN_NAME_KEYS = ['name', 'NAME', 'NAMELSAD'] as const;

/**
 * The name an author reads for a feature: its display name where its plain name could be two
 * regions ("Baltimore County", "Baltimore city"), else its name, else its id. Boundaries keyed by
 * a field of their own (an upload) read an exact `name`, `NAME` or `NAMELSAD` field, else the id.
 */
function shownName(id: string, properties: Properties, idField: string): string {
  if (idField !== DEFAULT_ID_FIELD && !isEnriched(properties)) {
    const key = PLAIN_NAME_KEYS.find((name) => textOf(properties[name]) !== undefined);
    return (key && textOf(properties[key])) ?? id;
  }
  return textOf(properties.displayName) ?? textOf(properties.name) ?? id;
}

/** True when enrich wrote names, codes or aliases onto a feature, as on every bundled set. */
function isEnriched(properties: Properties): boolean {
  return Array.isArray(properties.codes) || Array.isArray(properties.aliases);
}

/**
 * A feature's compared names, its codes as written, and its parent terms keyed. Boundaries that
 * were never enriched and are keyed by a field of their own (an upload) match on that field alone,
 * as a name folded ("Old  Town", "W-02") or as a code (the field's value, which an upload also
 * writes as the shape's id), so the count the upload dialog shows for a field is what the map
 * gets. An enriched set keyed by a custom field also matches its own names.
 */
function namedRecord(record: FeatureRecord, idField: string): NamedRecord & { codes: string[] } {
  if (idField !== DEFAULT_ID_FIELD && !isEnriched(record.properties)) {
    const own = nameKey(record.id);
    return {
      id: record.id,
      name: own,
      names: own ? [own] : [],
      codes: [...new Set(codesOf(record, idField))],
      parents: [],
    };
  }
  const { name, aliases } = record.properties;
  const own = nameKey(textOf(name) ?? '');
  const custom = idField === DEFAULT_ID_FIELD ? [] : [nameKey(record.id)];
  const texts = [own, ...custom, ...textsOf(aliases).map(nameKey)];
  return {
    id: record.id,
    name: own,
    names: [...new Set(texts.filter((key) => key !== ''))],
    codes: [...new Set(codesOf(record, idField))],
    parents: parentTermsOf(record.properties).map(parentKeys),
  };
}

function buildIndex(geo: Geo): FeatureIndex {
  const records = featureRecords(geo);
  const idField = geo.idField ?? DEFAULT_ID_FIELD;
  const names = new Map<string, number[]>();
  const codes = new Map<string, number[]>();
  const named = records.map((record) => namedRecord(record, idField));
  named.forEach((entry, position) => {
    for (const key of entry.names) addTerm(names, key, position);
    for (const code of entry.codes) addTerm(codes, codeKey(code), position);
  });
  const codesById = new Map(named.map(({ id, codes: written }) => [id, written]));
  return {
    features: records.map(({ id, properties }) => ({
      id,
      name: shownName(id, properties, idField),
    })),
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
            (parent === undefined || parentMatches(parentTermsOf(record.properties), parent)),
        )
        .map(({ id }) => id);
    },
    named: namedLookup(named),
    codes: (id) => codesById.get(id) ?? [],
  };
}

/**
 * The lookup by name, code, alias and parent (its id or any of its `parentTerms`) over
 * `geo.features`, the same object for the same features object. Reads enriched
 * `RegionProperties`, and falls back to the feature id and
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
