/**
 * What the geography picker keeps while the upload dialog stands in for it: the search text and
 * the set the author selected. The picker's owner holds it, so Back from Upload returns to the
 * picker as the author left it; closing either dialog forgets it.
 */
import type { BundledGeographyId } from '@openstudio/core/geography/types';
import { useCallback, useState } from 'react';

/** The picker's search text and selection, kept by its owner. */
export interface PickerMemory {
  query: string;
  setQuery: (query: string) => void;
  /** The set the author selected, or undefined to show the preselected one. */
  picked: BundledGeographyId | undefined;
  setPicked: (id: BundledGeographyId | undefined) => void;
  /** Forgets both, for when the dialogs close. */
  forget: () => void;
}

/** Keeps the picker's search text and selection across the upload dialog. */
export function usePickerMemory(): PickerMemory {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<BundledGeographyId | undefined>();
  const forget = useCallback(() => {
    setQuery('');
    setPicked(undefined);
  }, []);
  return { query, setQuery, picked, setPicked, forget };
}
