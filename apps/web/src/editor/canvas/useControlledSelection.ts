/** Synchronizes editor part selection while preserving untracked keyboard selection. */
import type { ElementRef } from '@opendata-ai/openchart-core';
import type { MountedVisualization } from '@openstudio/mount';
import { type RefObject, useCallback, useEffect, useRef } from 'react';
import type { PreviewProps } from './preview-contract';

/** Draws controlled selections, clearing only the part previously controlled by React. */
export function useControlledSelection(
  instance: RefObject<MountedVisualization | null>,
  actual: RefObject<ElementRef | null>,
  interaction: PreviewProps['interaction'],
  selectedElement: PreviewProps['selectedElement'],
) {
  const lastControlledSelection = useRef<string | null>(null);
  const synchronize = useCallback(() => {
    const renderer = instance.current;
    if (interaction === 'read' || renderer?.kind !== 'chart') return;
    const selected = JSON.stringify(actual.current);
    const previous = lastControlledSelection.current;
    lastControlledSelection.current = null;
    if (selectedElement) {
      if (selected !== JSON.stringify(selectedElement)) renderer.select(selectedElement);
      lastControlledSelection.current = JSON.stringify(actual.current);
    } else if (selected === previous) renderer.select(null);
  }, [instance, actual, interaction, selectedElement]);
  useEffect(synchronize);
  return synchronize;
}
