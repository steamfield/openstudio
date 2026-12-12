/**
 * Seeded randomness for the fixture generator. Every builder makes its own Faker instance from a
 * seed and a name, so a call gives the same data every time, and adding another builder or
 * another test never changes what an existing call returns.
 */
import { base, en, Faker } from '@faker-js/faker';

/** The seed every builder uses when a test does not pass one. */
export const DEFAULT_SEED = 20_240_611;

/**
 * The moment relative dates are measured from, so "the past five years" is the same on every day
 * the suite runs.
 */
export const FIXED_NOW = new Date('2025-06-15T12:00:00.000Z');

/** A 32-bit FNV-1a hash of `text`, to mix a builder's name into its seed. */
function hashOf(text: string): number {
  let hash = 0x811c9dc5;
  for (const character of text) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * A Faker instance of its own for one builder: English (United States) data, seeded from `seed`
 * mixed with `stream`, with relative dates measured from {@link FIXED_NOW}. Two streams of the
 * same seed are independent, and the same stream and seed always repeat.
 */
export function fakerFor(seed: number, stream: string): Faker {
  const faker = new Faker({ locale: [en, base], seed: (seed ^ hashOf(stream)) >>> 0 });
  faker.setDefaultRefDate(FIXED_NOW);
  return faker;
}

/** A source of ids that count up from one, for importing a table with stable row ids. */
export function sequentialIds(prefix = 'row'): () => string {
  let next = 0;
  return () => `${prefix}-${++next}`;
}
