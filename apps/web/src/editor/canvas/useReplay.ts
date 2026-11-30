/** Replays chart entrances without replacing their renderer or reader state. */

import { messageOf } from '@openstudio/core/errors';
import { useEffect, useRef } from 'react';
import type { ChartInteractionOptions } from './useChartInteraction';

/** Plays each requested replay on the mounted chart; tables and maps remount separately. @throws Never; failures reach onFailure. */
export function useReplay(
  replay: number,
  instance: ChartInteractionOptions['instance'],
  drawn: () => void,
  onFailure: (message: string) => void,
) {
  const lastReplay = useRef(replay);
  useEffect(() => {
    if (lastReplay.current === replay) return;
    lastReplay.current = replay;
    const renderer = instance.current;
    if (renderer?.kind !== 'chart') return;
    try {
      renderer.instance.replayEntrance();
      drawn();
    } catch (reason) {
      onFailure(messageOf(reason));
    }
  }, [replay, instance, drawn, onFailure]);
}
