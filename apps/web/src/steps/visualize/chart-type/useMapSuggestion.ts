/** Adds a map to the suggested chart types when the table's places suit one. */

import type { DataRow } from '@opendata-ai/openchart-core';
import type { ColumnProfile, GalleryTypeId } from '@openstudio/core/chart-types/types';
import { useEffect, useMemo, useState } from 'react';
import { couldSuitMap, loadPickerSets, type PickerSet, suitsMap } from './geography-ranking';

const SHOWN = 3;

/**
 * `types` with the choropleth second, so the usual first choice stays first. A table too long for
 * a readable chart puts the map ahead of the table instead. The place names load once; until then,
 * or if they can't load, `types` is returned as it is.
 * @throws Never.
 */
export function useMapSuggestion(
  types: GalleryTypeId[],
  rows: DataRow[],
  profile: ColumnProfile,
): GalleryTypeId[] {
  const [sets, setSets] = useState<PickerSet[]>();
  const fields = useMemo(
    () => Object.fromEntries(profile.columns.map(({ field, type }) => [field, type])),
    [profile],
  );
  const wanted = couldSuitMap(rows, fields);
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    loadPickerSets().then(
      (loaded) => {
        if (current) setSets(loaded);
      },
      (error: unknown) =>
        console.warn('The place names could not be loaded for chart suggestions.', error),
    );
    return () => {
      current = false;
    };
  }, [wanted]);
  const suits = useMemo(
    () => sets !== undefined && suitsMap(rows, fields, sets),
    [sets, rows, fields],
  );
  if (!suits) return types;
  const [first, ...rest] = types;
  if (first === undefined || first === 'table') return ['choropleth', ...types];
  return [first, 'choropleth' as const, ...rest].slice(0, SHOWN);
}
