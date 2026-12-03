/**
 * How far the publish frame scales down to fit its column: the chart lays out
 * at the preview's full width (1280 px for Desktop), and the stage shows that
 * layout at `zoom` when the column is narrower. CSS `zoom` changes layout size
 * too, so the stage's height follows without measuring the chart.
 */
import { type RefObject, useEffect, useState } from 'react';

/** The zoom that fits `width` CSS px into `stage`, at most 1. 1 until measured. */
export function useFitZoom(stage: RefObject<HTMLElement | null>, width: number): number {
  const [available, setAvailable] = useState<number | null>(null);
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    // A zero width means the stage is not laid out (hidden): keep the last real one.
    const measure = () => {
      const measured = element.getBoundingClientRect().width;
      if (measured > 0) setAvailable(measured);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [stage]);
  return available === null ? 1 : Math.min(1, available / width);
}
