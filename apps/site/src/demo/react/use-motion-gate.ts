/** Hydration and reduced motion, without loading a motion engine. */
import { MOTION_OK_QUERY } from '../../scripts/motion/reduced';
import { useHydrated } from './use-hydrated';
import { useMediaQuery } from './use-media-query';

export function useMotionGate(): { hydrated: boolean; motion: boolean } {
  const hydrated = useHydrated();
  const allowed = useMediaQuery(MOTION_OK_QUERY, false);
  return { hydrated, motion: hydrated && allowed };
}
