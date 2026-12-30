/**
 * The regions of a bundled set that its own projection leaves out on purpose: albersUsa draws
 * the 50 states and DC and nothing else, so the US territories in the US sets never project.
 * Kept in core beside the set names, since core cannot import the catalog in
 * `packages/geography`, and the render report must tell these apart from regions that fail to
 * project for some other reason. Pure.
 */
import { featureIndex } from './feature-index';
import type { BundledGeographyId, FeatureIndex, GeographyRef, LoadedGeography } from './types';

/** State FIPS codes of the territories albersUsa leaves out: AS, GU, MP, PR and VI. */
const US_TERRITORY_CODES = ['60', '66', '69', '72', '78'] as const;

/**
 * For each bundled set whose projection leaves regions out, the code each such region's id
 * starts with: a territory's state code, which its counties' 5-digit codes start with too.
 */
const LEFT_OUT_BY_PROJECTION: Partial<Record<BundledGeographyId, readonly string[]>> = {
  'us-states': US_TERRITORY_CODES,
  'us-counties': US_TERRITORY_CODES,
};

/**
 * The ids of the regions in `geo` that the set `geography` names leaves out of its projection on
 * purpose; empty for an uploaded set or a set whose projection draws every region. Read from ids
 * alone, since a set's display names and the engine's names can differ.
 */
export function regionsLeftOutOnPurpose(
  geography: GeographyRef | undefined,
  geo: LoadedGeography['geo'],
): ReadonlySet<string> {
  const source = geography?.source;
  return projectionGaps(
    source?.kind === 'bundled' ? source.id : undefined,
    featureIndex(geo),
    geo.projection,
  );
}

/** The picker has only names and ids. With no authored projection, use the set's default. */
export function projectionGaps(
  id: BundledGeographyId | undefined,
  index: FeatureIndex,
  projection?: LoadedGeography['geo']['projection'],
): ReadonlySet<string> {
  const type = typeof projection === 'string' ? projection : projection?.type;
  if (type && type !== 'albersUsa') return new Set();
  const codes = id && LEFT_OUT_BY_PROJECTION[id];
  if (!codes) return new Set();
  return new Set(
    index.features.map(({ id }) => id).filter((id) => codes.some((code) => id.startsWith(code))),
  );
}
