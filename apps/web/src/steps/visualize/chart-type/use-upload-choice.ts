/**
 * Which set of boundaries and which field the upload dialog uses: the author's choice once made,
 * else the set and field that match the most of the table's places. A new file starts over.
 */
import type { UploadedBoundaries, UploadedSet } from '@openstudio/geography/uploaded';
import { useMemo, useState } from 'react';
import { bestField, type FieldMatch } from './upload-matches';
import { type SetMatches, setKey } from './upload-read';

/** One set with its fields' matches and the field it would use. */
export interface MatchedSet {
  set: UploadedSet;
  key: string;
  matches: Map<string, FieldMatch>;
  best: string | undefined;
}

/** What {@link useUploadChoice} returns. */
export interface UploadChoice {
  sets: MatchedSet[];
  chosenSet: MatchedSet | undefined;
  field: string | undefined;
  chooseSet: (key: string) => void;
  chooseField: (field: string) => void;
}

/** The author's choices for one file. */
interface Picked {
  boundaries: UploadedBoundaries | undefined;
  set?: string;
  field?: string;
}

/** How many places `entry`'s best field matches; -1 for a set with no usable field. */
function bestCount(entry: MatchedSet | undefined): number {
  if (entry?.best === undefined) return -1;
  return entry.matches.get(entry.best)?.matched ?? 0;
}

/** The set and field the dialog uses for `boundaries`, read with `matches`. */
export function useUploadChoice(
  boundaries: UploadedBoundaries | undefined,
  matches: SetMatches | undefined,
): UploadChoice {
  const [picked, setPicked] = useState<Picked>({ boundaries: undefined });
  const sets = useMemo(
    () =>
      (boundaries?.sets ?? []).map((set): MatchedSet => {
        const key = setKey(set.objectKey);
        const byField = new Map(matches?.get(key) ?? []);
        return { set, key, matches: byField, best: bestField(set.candidates, byField) };
      }),
    [boundaries, matches],
  );
  const own = picked.boundaries === boundaries ? picked : { boundaries };
  const mostMatched = sets.reduce<MatchedSet | undefined>(
    (best, next) => (bestCount(next) > bestCount(best) ? next : best),
    undefined,
  );
  const chosenSet = sets.find(({ key }) => key === own.set) ?? mostMatched;
  const field = own.set === chosenSet?.key && own.field ? own.field : chosenSet?.best;
  return {
    sets,
    chosenSet,
    field,
    chooseSet: (key) => setPicked({ boundaries, set: key }),
    chooseField: (next) => setPicked({ boundaries, set: chosenSet?.key, field: next }),
  };
}
