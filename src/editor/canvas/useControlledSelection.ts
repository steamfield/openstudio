/** Synchronizes editor part selection while preserving untracked keyboard selection. */
import { useEffect, useRef } from 'react';
import type { PreviewProps } from './preview-contract';
import type { ChartInteractionOptions } from './useChartInteraction';

/** Draws the controlled part after every render, including mounts and replays. @throws From the renderer if selection fails. */
export function useControlledSelection(
  instance: ChartInteractionOptions['instance'],
  interaction: PreviewProps['interaction'],
  selectedElement: PreviewProps['selectedElement'],
) {
  const lastControlledSelection = useRef<string | null>(null);
  useEffect(() => {
    const chart = instance.current;
    if (interaction === 'read' || !chart || !('getSelectedElement' in chart)) return;
    const selected = JSON.stringify(chart.getSelectedElement());
    // Keyboard navigation can select text that the editor does not track.
    const previous = lastControlledSelection.current;
    lastControlledSelection.current = null;
    if (selectedElement) {
      if (selected !== JSON.stringify(selectedElement)) chart.select(selectedElement);
      lastControlledSelection.current = JSON.stringify(chart.getSelectedElement());
    } else if (selected === previous) chart.deselect();
  });
}
