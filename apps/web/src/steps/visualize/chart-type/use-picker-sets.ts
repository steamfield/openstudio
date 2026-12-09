/**
 * The geography picker's name tables as React state: loaded once per opening, with whether that
 * failed and a way to try again.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadPickerSets, type PickerSet } from './geography-ranking';

/** What {@link usePickerSets} gives the dialog. */
export interface PickerSetsState {
  /** The sets with their names indexes, or undefined while they load or after a failure. */
  sets: PickerSet[] | undefined;
  listFailed: boolean;
  retryList: () => void;
}

/**
 * Loads the sets' name tables when the dialog mounts and on `retryList`. A failure is logged here,
 * once, and a result that lands after the dialog closed is ignored.
 */
export function usePickerSets(): PickerSetsState {
  const [sets, setSets] = useState<PickerSet[] | undefined>();
  const [listFailed, setListFailed] = useState(false);
  const open = useRef(true);
  const retryList = useCallback(() => {
    setListFailed(false);
    loadPickerSets().then(
      (loaded) => open.current && setSets(loaded),
      (error: unknown) => {
        console.warn('The geography list could not be loaded.', error);
        if (open.current) setListFailed(true);
      },
    );
  }, []);
  useEffect(() => {
    open.current = true;
    retryList();
    return () => {
      open.current = false;
    };
  }, [retryList]);
  return { sets, listFailed, retryList };
}
