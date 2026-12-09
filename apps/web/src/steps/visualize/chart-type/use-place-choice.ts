/**
 * Which place columns the geography picker reads for each set: the author's own choice in the
 * dialog, else the map's match for the set it already draws, else the ranking's columns. From that
 * it gives each set's count, the match the data checks read, and the columns a press sends, which
 * are left out when they are what the map would choose itself.
 */
import type { PlaceCount } from '@openstudio/core/geography/match';
import type { BundledGeographyId, GeographyMatch } from '@openstudio/core/geography/types';
import type { StudioProject } from '@openstudio/core/project';
import { useCallback, useMemo, useState } from 'react';
import { matchedPlaces, type PickerSet, type Ranking } from './geography-ranking';

/** What {@link usePlaceChoice} reads. */
export interface PlaceChoiceInput {
  rows: StudioProject['spec']['data'];
  sets: readonly PickerSet[] | undefined;
  ranking: Ranking | undefined;
  /** The set the map draws now, if it is a map. */
  current: BundledGeographyId | undefined;
  /** The map's match on `current`, if any. */
  seed: GeographyMatch | undefined;
}

/** What {@link usePlaceChoice} gives the dialog. */
export interface PlaceChoice {
  /** The columns the picker reads places from for set `id`; empty when none is known. */
  columnsOf: (id: BundledGeographyId) => string[];
  /** The match the data checks read for set `id`, or undefined when it has no columns. */
  matchOf: (id: BundledGeographyId) => GeographyMatch | undefined;
  /** Matched and counted places per set on the columns the picker reads for it. */
  counts: Partial<Record<BundledGeographyId, PlaceCount>>;
  /** True when the place fields stand on their own: the author chose columns, or the map draws `id`. */
  fieldsShown: (id: BundledGeographyId) => boolean;
  /** The author choosing `columns` for set `id`. */
  edit: (id: BundledGeographyId, columns: string[]) => void;
  /** The columns a press on `id` sends, or undefined when the map would choose them itself. */
  toSend: (id: BundledGeographyId) => string[] | undefined;
}

const sameColumns = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((column, position) => column === b[position]);

/** The picker's place columns per set; see the module comment. */
export function usePlaceChoice({
  rows,
  sets,
  ranking,
  current,
  seed,
}: PlaceChoiceInput): PlaceChoice {
  const [edited, setEdited] = useState<Partial<Record<BundledGeographyId, string[]>>>({});
  const seeded = useCallback(
    (id: BundledGeographyId) => (id === current ? seed : undefined),
    [current, seed],
  );
  const columnsOf = useCallback(
    (id: BundledGeographyId) =>
      edited[id] ?? seeded(id)?.columns ?? ranking?.fits[id]?.columns ?? [],
    [edited, seeded, ranking],
  );
  const matchOf = useCallback(
    (id: BundledGeographyId): GeographyMatch | undefined => {
      const columns = columnsOf(id);
      if (columns.length === 0) return undefined;
      const own = seeded(id);
      // The map's assignments and ignored places count only on the columns they were made for.
      return own && sameColumns(columns, own.columns) ? own : { columns };
    },
    [columnsOf, seeded],
  );
  const counts = useMemo(
    () =>
      Object.fromEntries(
        (sets ?? []).map((set) => {
          const match = matchOf(set.id);
          const own = edited[set.id] !== undefined || seeded(set.id) !== undefined;
          const none: PlaceCount = { matched: 0, places: 0 };
          const ranked = ranking?.fits[set.id]?.count ?? none;
          return [set.id, own ? (match ? matchedPlaces(rows, match, set.index) : none) : ranked];
        }),
      ),
    [sets, matchOf, edited, seeded, ranking, rows],
  );
  return {
    columnsOf,
    matchOf,
    counts,
    fieldsShown: (id) => edited[id] !== undefined || seeded(id) !== undefined,
    edit: (id, columns) => setEdited((previous) => ({ ...previous, [id]: columns })),
    toSend: (id) => {
      const columns = columnsOf(id);
      const own = seeded(id)?.columns ?? ranking?.fits[id]?.columns ?? [];
      return columns.length === 0 || sameColumns(columns, own) ? undefined : columns;
    },
  };
}
