/**
 * The regions under one parent, as `namedLookup` lists them, cost work in proportion to the set
 * once, not once per parent asked about. Matching a table asks for every distinct cell of a
 * candidate parent column, so per-ask work over every region made an upload of 10,000 rows on
 * 10,000 shapes take seconds. The work is counted as reads of each region's parent terms, not
 * timed.
 */
import { describe, expect, it } from 'vitest';
import { type NamedRecord, namedLookup, parentKeys } from './named-regions';

/** `records` with reads of `parents` counted, and the count so far. */
function countingParentReads(records: NamedRecord[]) {
  let reads = 0;
  const counted = records.map(
    (record) =>
      new Proxy(record, {
        get(target, property, receiver) {
          if (property === 'parents') reads += 1;
          return Reflect.get(target, property, receiver);
        },
      }),
  );
  return { records: counted, reads: () => reads };
}

/** `count` counties spread over states named "State 1" to "State 50", with postal codes S1 to S50. */
function counties(count: number): NamedRecord[] {
  return Array.from({ length: count }, (_, n) => {
    const state = (n % 50) + 1;
    return {
      id: String(n),
      name: `county ${n}`,
      names: [`county ${n}`],
      parents: [`State ${state}`, `S${state}`].map(parentKeys),
    };
  });
}

/** `count` uploaded shapes, which name no parent. */
function shapes(count: number): NamedRecord[] {
  return Array.from({ length: count }, (_, n) => ({
    id: String(n),
    name: `ward ${n}`,
    names: [`ward ${n}`],
    parents: [],
  }));
}

describe('namedLookup', () => {
  it('lists the regions under a parent by its name or code, in set order', () => {
    const named = namedLookup(counties(200));
    const ids = (parent: string) => named(parent).map(({ id }) => id);
    const third = Array.from({ length: 4 }, (_, n) => String(2 + n * 50));

    expect(ids('State 3')).toEqual(third);
    expect(ids('s3')).toEqual(third);
    expect(ids('Nowhere')).toEqual([]);
    expect(named().map(({ id }) => id)).toEqual(Array.from({ length: 200 }, (_, n) => String(n)));
  });

  it('reads each region once for thousands of distinct parents', () => {
    const { records, reads } = countingParentReads(counties(3000));
    const named = namedLookup(records);
    for (let n = 0; n < 3000; n += 1) named(`cell ${n}`);
    for (let state = 1; state <= 50; state += 1) named(`State ${state}`);

    expect(reads()).toBeLessThanOrEqual(3000);
  });

  it('reads each shape of an upload once, though no shape has a parent', () => {
    const { records, reads } = countingParentReads(shapes(10_000));
    const named = namedLookup(records);
    for (let n = 0; n < 10_000; n += 1) expect(named(`Ward ${n}`)).toEqual([]);

    expect(reads()).toBeLessThanOrEqual(10_000);
  });
});
