/**
 * Builds the lookup the matcher reads from a map's boundaries. Pure. A place is found by its name,
 * a code or an alias, compared after the normalizing rules below, so those rules live only here.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { isPlainObject } from '../project-format/fields';
import { isUnattached } from './predicates';
import type { FeatureIndex } from './types';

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
const COMBINING_MARKS = /\p{M}/gu;
const NOT_LETTER_DIGIT_OR_SPACE = /[^\p{L}\p{N}\s]/gu;
const RUNS_OF_SPACE = /\s+/gu;
const ALL_DIGITS = /^\d+$/;
const LEADING_ZEROS = /^0+(?=\d)/;

/** Indexes built so far, per features object and then per object key and id field. */
const memo = new WeakMap<object, Map<string, FeatureIndex>>();

/**
 * A name as the index compares it: no diacritics or punctuation, lowercase, single spaces,
 * trimmed.
 */
export function nameKey(text: string): string {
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

/** A parent term as both comparisons read it, worked out once per feature. */
interface ParentKeys {
  name: string;
  code: string;
}

function parentKeys(term: string): ParentKeys {
  return { name: nameKey(term), code: codeKey(term) };
}

/** {@link parentMatches} over terms already keyed. */
function keyedParentMatches(terms: readonly ParentKeys[], { name, code }: ParentKeys): boolean {
  return terms.some(
    (term) => (name !== '' && term.name === name) || (code !== '' && term.code === code),
  );
}

/**
 * The name an author reads for a feature: its display name where its plain name could be two
 * regions ("Baltimore County", "Baltimore city"), else its name, else its id.
 */
function shownName(id: string, properties: Properties): string {
  return textOf(properties.displayName) ?? textOf(properties.name) ?? id;
}

/** One feature's compared names and the terms its parent answers to. */
interface NamedRecord {
  id: string;
  names: string[];
  parents: ParentKeys[];
}

/**
 * `FeatureIndex.named`, keeping each parent's list once built: a report asks for the same state
 * for every county row in it.
 */
function namedLookup(records: readonly NamedRecord[]): FeatureIndex['named'] {
  const lists = new Map<string, { id: string; names: readonly string[] }[]>();
  return (parent) => {
    const wanted = parent === undefined ? undefined : parentKeys(parent);
    const key = wanted === undefined ? '' : `${wanted.name}\u0000${wanted.code}`;
    const built = lists.get(key);
    if (built) return built;
    const list = records
      .filter(({ parents }) => wanted === undefined || keyedParentMatches(parents, wanted))
      .map(({ id, names }) => ({ id, names }));
    lists.set(key, list);
    return list;
  };
}

/** A feature's compared names, its codes as written, and its parent terms keyed. */
function namedRecord(record: FeatureRecord, idField: string): NamedRecord & { codes: string[] } {
  const { name, aliases } = record.properties;
  const texts = [textOf(name), ...textsOf(aliases)].map((text) => nameKey(text ?? ''));
  return {
    id: record.id,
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
    features: records.map(({ id, properties }) => ({ id, name: shownName(id, properties) })),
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
