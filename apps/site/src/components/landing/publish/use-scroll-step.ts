/**
 * The publish frame's link to the scroll, as React state: which preview width
 * (an index, widest first) the scroll gives the frame, or null while the scroll
 * does not drive it. Off under reduced motion (`withMotion` never runs), outside
 * FOLLOW_MEDIA, and for good once `following` turns false.
 */
import { type RefObject, useEffect, useState } from 'react';
import { useMotionTools } from '../../shared/use-motion-tools';
import { followFrameScroll, stepAtProgress } from './frame-scroll';

/**
 * @param frame The element whose travel through the viewport is measured.
 * @param count How many widths the scroll steps through.
 * @param following False once the reader has chosen a width.
 */
export function useScrollStep(
  frame: RefObject<HTMLElement | null>,
  count: number,
  following: boolean,
): number | null {
  const tools = useMotionTools('the publish frame');
  const [step, setStep] = useState<number | null>(null);
  useEffect(() => {
    const element = frame.current;
    if (!tools || !following || !element) return;
    const stop = followFrameScroll(tools, element, (progress) =>
      setStep(progress === null ? null : stepAtProgress(progress, count)),
    );
    return () => {
      stop();
      setStep(null);
    };
  }, [tools, following, frame, count]);
  return step;
}
