/**
 * A CSS media query as island state, updated when it starts or stops matching.
 * The server can't evaluate one, so the caller says what the server render
 * assumes; the first client render then corrects it.
 */
import { useCallback, useSyncExternalStore } from 'react';

/** True while `query` matches; `serverValue` on the server. */
export function useMediaQuery(query: string, serverValue: boolean): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}

/** The narrow stacked phone layout, matching the stylesheets. */
export const PHONE_QUERY = '(width < 40rem)';

/** The stacked page layout, in the same rem terms as the stylesheets' `width < 64rem`. */
export const STACKED_QUERY = '(width < 64rem)';

/** The stacked layout at tablet widths, matching the stylesheets' `40rem <= width < 64rem`. */
export const WIDE_STACK_QUERY = '(40rem <= width < 64rem)';
