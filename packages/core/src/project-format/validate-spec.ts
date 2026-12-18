/**
 * Validating a saved spec, upgrading fields OpenChart 9 removed and making the repairs OpenChart
 * 10's migration guide documents as safe. Every repair works on a copy, so a file on disk is
 * never changed by reading it.
 */

import {
  migrateSpecV8,
  migrateSpecV9,
  type ValidationError,
  type ValidationResult,
  validateSpec,
} from '@opendata-ai/openchart-engine';
import { sameJson } from '../document';
import { isPlainObject } from './fields';

/** A saved spec after its safe repairs, with the validation of the repaired copy. */
export interface SavedSpec {
  /** The input itself when it needed no repair, otherwise a repaired copy. */
  spec: unknown;
  validation: ValidationResult;
}

/** The types OpenChart 10 requires on a map's join, place and flow channels, which v9 inferred. */
const MAP_CHANNEL_TYPES: ReadonlyMap<string, 'nominal' | 'quantitative'> = new Map([
  ['/encoding/key/type', 'nominal'],
  ['/points/feature/type', 'nominal'],
  ['/lines/feature/type', 'nominal'],
  ['/lines/feature2/type', 'nominal'],
  ['/points/latitude/type', 'quantitative'],
  ['/points/longitude/type', 'quantitative'],
  ['/lines/latitude/type', 'quantitative'],
  ['/lines/longitude/type', 'quantitative'],
  ['/lines/latitude2/type', 'quantitative'],
  ['/lines/longitude2/type', 'quantitative'],
]);

/** A chart's or a layer's `type` field: the top level or any depth of `layer`. */
const CHART_TYPE_PATH = /^(?:\/layer\/\d+)*\/type$/;

function suggestsV8(validation: ValidationResult): boolean {
  return validation.errors.some((error) => error.suggestion?.includes('migrateSpecV8'));
}

/** The object holding the field `path` points at, or undefined when any step is not an object. */
function ownerAt(document: unknown, path: string): Record<string, unknown> | undefined {
  let owner = document;
  for (const token of path.split('/').slice(1, -1)) {
    if (Array.isArray(owner) && /^\d+$/.test(token)) owner = owner[Number(token)];
    else if (isPlainObject(owner) && Object.hasOwn(owner, token)) owner = owner[token];
    else return undefined;
  }
  return isPlainObject(owner) ? owner : undefined;
}

type SpecSource = 'project' | 'standalone';

// Studio with OpenChart 9 copied these channel options onto the facet. They
// never affected the panels and could go stale on subsequent color edits.
const COPIED_OPTIONS = new Set([
  'scale',
  'legend',
  'title',
  'format',
  'highlight',
  'axis',
  'bin',
  'timeUnit',
  'interval',
  'aggregate',
  'stack',
]);

function copiedFacetOption(
  spec: unknown,
  facet: Record<string, unknown>,
  name: string,
  source: SpecSource,
) {
  if (
    !COPIED_OPTIONS.has(name) ||
    !isPlainObject(spec) ||
    !isPlainObject(spec.encoding) ||
    typeof facet.field !== 'string'
  )
    return false;
  if (source === 'project') return true;
  // Standalone specs have no Studio provenance. Require an exact duplicate.
  return Object.entries(spec.encoding).some(
    ([key, channel]) =>
      key !== 'facet' &&
      isPlainObject(channel) &&
      channel.field === facet.field &&
      Object.hasOwn(channel, name) &&
      sameJson(channel[name], facet[name]),
  );
}

/** OpenChart 9 accepted an empty list. Omitting it restores the default series colors. */
export function legacyPalette(theme: unknown): unknown {
  if (!isPlainObject(theme)) return theme;
  if (Array.isArray(theme.colors) && theme.colors.length === 0) {
    const { colors: _empty, ...other } = theme;
    return other;
  }
  if (!isPlainObject(theme.colors)) return theme;
  const { categorical, ...colors } = theme.colors;
  return Array.isArray(categorical) && categorical.length === 0 ? { ...theme, colors } : theme;
}

/**
 * Removes `type: 'chart'` from a chart or layer that has a `mark` or `layer`, where OpenChart 10
 * reports it as unknown, and fills a map channel's missing type from `MAP_CHANNEL_TYPES`. Changes
 * only the paths `errors` name, on `copy`. Returns whether anything changed.
 */
function repairReported(
  copy: unknown,
  errors: readonly ValidationError[],
  source: SpecSource,
): boolean {
  const isMap = isPlainObject(copy) && copy.type === 'map';
  let changed = false;
  for (const { code, path } of errors) {
    const owner = ownerAt(copy, path);
    if (!owner) continue;
    if (
      code === 'INVALID_VALUE' &&
      (path === '/theme/colors' || path === '/theme/colors/categorical') &&
      isPlainObject(copy)
    ) {
      const theme = legacyPalette(copy.theme);
      if (theme !== copy.theme) {
        copy.theme = theme;
        changed = true;
      }
      continue;
    }
    const facetOption = code === 'INVALID_VALUE' && /^\/encoding\/facet\/([^/]+)$/.exec(path);
    if (facetOption && copiedFacetOption(copy, owner, facetOption[1], source)) {
      delete owner[facetOption[1]];
      changed = true;
      continue;
    }
    const fill = isMap && code === 'MISSING_FIELD' ? MAP_CHANNEL_TYPES.get(path) : undefined;
    if (fill && owner.type === undefined && typeof owner.field === 'string') {
      owner.type = fill;
      changed = true;
    } else if (
      code === 'INVALID_VALUE' &&
      CHART_TYPE_PATH.test(path) &&
      owner.type === 'chart' &&
      ('mark' in owner || 'layer' in owner)
    ) {
      delete owner.type;
      changed = true;
    }
  }
  return changed;
}

/**
 * Upgrades fields OpenChart 9 removed when the validator asks for it. A failed upgrade returns
 * undefined: the original errors explain the document better than a failed migration does.
 */
function upgradedFromV8(spec: unknown): unknown {
  try {
    return migrateSpecV8(spec, { styling: 'v9' }).spec;
  } catch {
    return undefined;
  }
}

/**
 * `input` validated, after the safe repairs a document saved for an earlier OpenChart needs: the
 * v8 upgrade the validator suggests, `type: 'chart'` removed from charts and layers that have a
 * mark, a map's join, place and flow channel types filled where they are missing, and a chart's
 * top-level credit moved to a free `chrome.source` (OpenChart's `migrateSpecV9`, without
 * `stripUnknown`). Redundant facet options and empty palettes from Studio 9 are repaired. Other fields stay as written and invalid options are reported. `input` itself is never changed.
 */
export function readSavedSpec(input: unknown, source: SpecSource): SavedSpec {
  const first = validateSpec(input);
  if (first.valid) return { spec: input, validation: first };

  let spec = input;
  let upgradedV8 = false;
  if (suggestsV8(first)) {
    const upgraded = upgradedFromV8(spec);
    if (upgraded === undefined) return { spec: input, validation: first };
    spec = upgraded;
    upgradedV8 = true;
  }
  const copy = structuredClone(spec);
  const reported = spec === input ? first : validateSpec(spec);
  const repaired = repairReported(copy, reported.errors, source);
  const migrated = migrateSpecV9(copy);
  if (!upgradedV8 && !repaired && migrated.repairs.length === 0)
    return { spec: input, validation: first };

  return { spec: migrated.spec, validation: validateSpec(migrated.spec) };
}

/** Validate a spec, upgrading and repairing documents saved for an earlier OpenChart. */
export function validateProjectSpec(input: unknown): ValidationResult {
  return readSavedSpec(input, 'standalone').validation;
}
