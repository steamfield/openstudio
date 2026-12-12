/** Picks the real places a table is about, and the values that move them. */
import type { Faker } from '@faker-js/faker';
import type { Measure } from './measures';
import { STATE_PLACES } from './places-us';
import { COUNTRY_PLACES } from './places-world';
import { rounded } from './table-core';

/** The kinds of place a table can be about. */
export type EntityKind = 'states' | 'countries';

/** The places a table covers, with the heading of the column that names them. */
export interface Entities {
  heading: string;
  names: string[];
  kind: EntityKind;
}

/**
 * `count` distinct places of `kind`, in the order the faker draws them, or exactly `names` when a
 * test pins them. @throws {RangeError} When `count` is more than there are places.
 */
export function pickEntities(
  faker: Faker,
  kind: EntityKind,
  count: number,
  names?: readonly string[],
): Entities {
  const heading = kind === 'states' ? 'State' : 'Country';
  if (names) return { heading, names: [...names], kind };
  const all = (kind === 'states' ? STATE_PLACES : COUNTRY_PLACES).map(({ name }) => name);
  if (count > all.length)
    throw new RangeError(`Only ${all.length} ${kind} are available, not ${count}.`);
  return { heading, names: faker.helpers.arrayElements(all, count), kind };
}

/** The agency a table over these places credits for `measure`. */
export function sourceFor(measure: Measure, kind: EntityKind): string {
  return kind === 'states' ? measure.usSource : measure.worldSource;
}

/** The value `measure` takes for one place in its first year. */
export function startValue(faker: Faker, measure: Measure): number {
  return faker.number.float({ min: measure.low, max: measure.high });
}

/**
 * One place's values over `years` steps: a start that drifts the way the measure does, each place at
 * its own pace, with a shared wobble per year (`common`, one factor per year) so places move
 * together and a little noise of their own. Stays inside the measure's believable range.
 */
export function walkValues(
  faker: Faker,
  measure: Measure,
  start: number,
  common: readonly number[],
): number[] {
  const pace = measure.drift * faker.number.float({ min: 0.4, max: 1.6 });
  const floor = measure.low * 0.6;
  const ceiling = measure.ceiling ?? measure.high * 1.6;
  return common.map((wobble, step) => {
    const noise = faker.number.float({ min: -0.012, max: 0.012 });
    const value = start * (1 + pace) ** step * (1 + wobble) * (1 + noise);
    return rounded(Math.min(ceiling, Math.max(floor, value)), measure.decimals);
  });
}

/** One shared wobble factor per year, small enough to leave the trend visible. */
export function sharedWobble(faker: Faker, years: number): number[] {
  return Array.from({ length: years }, () => faker.number.float({ min: -0.025, max: 0.025 }));
}
