/** Synchronizes editor part selection while preserving untracked keyboard selection. */

import { messageOf } from '@openstudio/core/errors';
import { useEffect, useRef } from 'react';
import type { PreviewProps } from './preview-contract';
import type { ChartInteractionOptions } from './useChartInteraction';

/** Draws the controlled part after every render, including mounts and replays. @throws Never; failures reach onFailure. */
export function useControlledSelection(
  instance: ChartInteractionOptions['instance'],
  interaction: PreviewProps['interaction'],
  selectedElement: PreviewProps['selectedElement'],
  onFailure: (message: string) => void,
) {
  const lastControlledSelection = useRef<string | null>(null);
  useEffect(() => {
    const renderer = instance.current;
    if (interaction === 'read' || renderer?.kind !== 'chart') return;
    try {
      const chart = renderer.instance;
      const selected = JSON.stringify(chart.getSelectedElement());
      // Keyboard navigation can select text that the editor does not track.
      const previous = lastControlledSelection.current;
      lastControlledSelection.current = null;
      if (selectedElement) {
        if (selected !== JSON.stringify(selectedElement)) chart.select(selectedElement);
        lastControlledSelection.current = JSON.stringify(chart.getSelectedElement());
      } else if (selected === previous) chart.deselect();
    } catch (reason) {
      onFailure(messageOf(reason));
    }
  });
}
