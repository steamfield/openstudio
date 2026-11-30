/** Switches chart interaction in place and owns the observation reader lifecycle. */
import type { ChartSpec, ReaderSelection } from '@opendata-ai/openchart-core';
import {
  type ChartInstance,
  createReader,
  type GeoMapInstance,
  type ReaderController,
  type TableInstance,
} from '@opendata-ai/openchart-vanilla';
import { type RefObject, useCallback, useEffect, useRef } from 'react';
import type { SupportedSpec } from '../../core/spec-kind';
import { EMPTY_SELECTION } from '../state/selection';

/** Renderer references shared with the preview's mount and update effects. @throws Never. */
export interface ChartInteractionOptions {
  interaction: 'read' | 'select' | 'edit';
  instance: RefObject<ChartInstance | TableInstance | GeoMapInstance | null>;
  container: RefObject<HTMLDivElement | null>;
  mountedSpec: RefObject<SupportedSpec | null>;
  onInspect(state: ReaderSelection): void;
}

/** Keeps the reader attached only in read mode without replacing the chart SVG. @throws From the renderer if switching modes fails. */
export function useChartInteraction({
  interaction,
  instance,
  container,
  mountedSpec,
  onInspect,
}: ChartInteractionOptions) {
  const reader = useRef<ReaderController | null>(null);
  const latestInspect = useRef(onInspect);
  latestInspect.current = onInspect;
  const stopReader = useCallback(() => {
    if (!reader.current) return;
    reader.current.destroy();
    reader.current = null;
    latestInspect.current(EMPTY_SELECTION);
  }, []);
  const startReader = useCallback(
    (chart: ChartInstance, spec: ChartSpec) => {
      if (container.current)
        reader.current = createReader(container.current, chart, spec, (state) =>
          latestInspect.current(state),
        );
    },
    [container],
  );
  useEffect(() => {
    const chart = instance.current;
    if (!chart || !('getInteraction' in chart) || chart.getInteraction() === interaction) return;
    if (interaction !== 'read') stopReader();
    chart.setInteraction(interaction);
    const spec = mountedSpec.current;
    if (interaction === 'read' && spec && !('type' in spec)) startReader(chart, spec);
  }, [interaction, instance, mountedSpec, startReader, stopReader]);
  return { reader, startReader, stopReader };
}
