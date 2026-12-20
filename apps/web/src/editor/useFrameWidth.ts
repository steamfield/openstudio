import { useSyncExternalStore } from 'react';

/** The frame's width, which the panels and the desk share. */
export function useFrameWidth(): number {
  return useSyncExternalStore(
    (listener) => {
      window.addEventListener('resize', listener);
      return () => window.removeEventListener('resize', listener);
    },
    () => document.documentElement.clientWidth,
  );
}
