/** The shared visibility and entrance gate for islands without a pointer script. */
import { type RefObject, useEffect, useState } from 'react';
import { type Stage, watchStage } from '../player/stage';

export function useStage(element: RefObject<HTMLElement | null>): Stage {
  const [stage, setStage] = useState<Stage>({ ready: false, offscreen: true, hidden: false });
  useEffect(() => {
    const target = element.current;
    if (target) return watchStage(target, setStage);
  }, [element]);
  return stage;
}
