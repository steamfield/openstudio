/** Synchronizes editor part selection while preserving untracked keyboard selection. */
import type { ElementRef } from '@opendata-ai/openchart-core';
import type { MountedVisualization } from '@openstudio/mount';
import { type RefObject, useCallback, useEffect, useRef } from 'react';
import type { PreviewProps } from './preview-contract';

/** A legend entry and its marks name the same controlled series. */
function selectionKey(element: ElementRef | null | undefined): string | undefined {
  return element?.type === 'legend-entry' ||
    element?.type === 'series' ||
    (element?.type === 'mark' && element.series !== undefined)
    ? JSON.stringify(['series', element.series])
    : JSON.stringify(element);
}

/** Draws controlled selections, clearing only the part previously controlled by React. */
export function useControlledSelection(
  instance: RefObject<MountedVisualization | null>,
  actual: RefObject<ElementRef | null>,
  interaction: PreviewProps['interaction'],
  selectedElement: PreviewProps['selectedElement'],
  synchronizing: RefObject<boolean>,
) {
  const lastControlledSelection = useRef<string | null>(null);
  const synchronize = useCallback(() => {
    const renderer = instance.current;
    if (interaction === 'read' || renderer?.kind !== 'chart') return;
    const selected = selectionKey(actual.current);
    const previous = lastControlledSelection.current;
    lastControlledSelection.current = null;
    if (selectedElement) {
      if (selected !== selectionKey(selectedElement)) {
        synchronizing.current = true;
        try {
          renderer.select(selectedElement, { focus: false });
        } finally {
          synchronizing.current = false;
        }
      }
      lastControlledSelection.current = selectionKey(actual.current) ?? null;
    } else if (selected === previous) renderer.select(null);
  }, [instance, actual, interaction, selectedElement, synchronizing]);
  useEffect(synchronize);
  return synchronize;
}
