/**
 * A real `FeatureIndex` that counts how often anything reads a region's name list from
 * `named()`, so a test can bound the work a near-match search does without timing it: a search
 * that files each list once reads every region's names once, however many places it searches,
 * while one that compares every place with every name reads them once per place.
 */
import type { FeatureIndex } from '../src/geography/types';

type Named = ReturnType<FeatureIndex['named']>;

/** `index` with `named` counting reads of `names`, and the count so far. */
export function countingNameReads(index: FeatureIndex): {
  index: FeatureIndex;
  reads: () => number;
} {
  let reads = 0;
  // Keeps one counted list per list `index` returns, so a cache keyed on the list still works.
  const counted = new WeakMap<Named, Named>();
  const named: FeatureIndex['named'] = (parent) => {
    const list = index.named(parent);
    const known = counted.get(list);
    if (known) return known;
    const wrapped = list.map(
      (region) =>
        new Proxy(region, {
          get(target, property, receiver) {
            if (property === 'names') reads += 1;
            return Reflect.get(target, property, receiver);
          },
        }),
    );
    counted.set(list, wrapped);
    return wrapped;
  };
  return { index: { ...index, named }, reads: () => reads };
}
