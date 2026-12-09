/**
 * Lists the properties of a set's areas that could name each region, as the upload dialog's
 * "Region names are in" list shows them: text and number values only (an object or a list never
 * names a region), with samples, counts and whether every shape shares one value. Pure.
 */
import type { AreaShape } from './upload-shapes';
import type { IdPropertyCandidate } from './uploaded';

/** How many samples a candidate shows. Kept here and in `PROPERTY_SAMPLES`, which re-exports it. */
export const SAMPLE_COUNT = 3;

/** The text a property value names a region by, or undefined for a value that cannot. */
export function regionText(value: unknown): string | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : undefined;
  if (typeof value !== 'string') return undefined;
  return value.trim() === '' ? undefined : value;
}

/** Every value each property takes, in shape order, with the shape's own id as property "id". */
function valuesByProperty(areas: readonly AreaShape[]): Map<string, string[]> {
  const byProperty = new Map<string, string[]>();
  const add = (property: string, text: string | undefined) => {
    if (text === undefined) return;
    const values = byProperty.get(property) ?? [];
    values.push(text);
    byProperty.set(property, values);
  };
  const hasOwnIdProperty = areas.some(({ properties }) => Object.hasOwn(properties, 'id'));
  for (const { id, properties } of areas) {
    for (const [property, value] of Object.entries(properties)) add(property, regionText(value));
    if (!hasOwnIdProperty) add('id', regionText(id));
  }
  return byProperty;
}

/** The candidate for one property from its values in shape order. */
function candidateOf(
  property: string,
  values: readonly string[],
  shapes: number,
): IdPropertyCandidate {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  const distinct = counts.size;
  return {
    property,
    samples: [...counts.keys()].slice(0, SAMPLE_COUNT),
    shapes: values.length,
    distinct,
    // A single shape's value tells it apart from nothing, so only a shared value is constant.
    constant: distinct === 1 && shapes > 1,
    unique: distinct === values.length,
    repeated: [...counts]
      .filter(([, count]) => count > 1)
      .map(([value, count]) => ({ value, shapes: count })),
  };
}

function isNumeric(candidate: IdPropertyCandidate): boolean {
  return candidate.samples.every((sample) => /^-?\d+(\.\d+)?$/.test(sample));
}

/**
 * Sort weight: usable before constant, then names before codes, then unique before repeated.
 * Lower sorts first; equal weights keep the file's order.
 */
function weight(candidate: IdPropertyCandidate): number {
  return (candidate.constant ? 4 : 0) + (isNumeric(candidate) ? 2 : 0) + (candidate.unique ? 0 : 1);
}

/** The properties that could name the regions of `areas`, the likeliest first. */
export function idCandidates(areas: readonly AreaShape[]): IdPropertyCandidate[] {
  const candidates = [...valuesByProperty(areas)].map(([property, values]) =>
    candidateOf(property, values, areas.length),
  );
  return candidates
    .map((candidate, order) => ({ candidate, order }))
    .sort((a, b) => weight(a.candidate) - weight(b.candidate) || a.order - b.order)
    .map(({ candidate }) => candidate);
}
