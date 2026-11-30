/** Switches chart interaction in place and owns the observation reader lifecycle. */
import type { ChartSpec, ReaderSelection } from '@opendata-ai/openchart-core';
import {
  type ChartInstance,
  createReader,
  type ReaderController,
} from '@opendata-ai/openchart-vanilla';
import { messageOf } from '@openstudio/core/errors';
import { chartOf, type SupportedSpec } from '@openstudio/core/spec-kind';
import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { EMPTY_SELECTION } from '../state/selection';
import type { PreviewRenderer } from './mountRenderer';

/** Renderer references shared with the preview's mount and update effects. @throws Never. */
export interface ChartInteractionOptions {
  interaction: 'read' | 'select' | 'edit';
  instance: RefObject<PreviewRenderer | null>;
  container: RefObject<HTMLDivElement | null>;
  mountedSpec: RefObject<SupportedSpec | null>;
  onInspect(state: ReaderSelection): void;
  onFailure(message: string): void;
}

/** Keeps the reader attached only in read mode without replacing the chart SVG. @throws Never; failures reach onFailure. */
export function useChartInteraction({
  interaction,
  instance,
  container,
  mountedSpec,
  onInspect,
  onFailure,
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
    const renderer = instance.current;
    if (renderer?.kind !== 'chart') return;
    try {
      const chart = renderer.instance;
      if (chart.getInteraction() === interaction) return;
      if (interaction !== 'read') stopReader();
      chart.setInteraction(interaction);
      const spec = mountedSpec.current && chartOf(mountedSpec.current);
      if (interaction === 'read' && spec) startReader(chart, spec);
    } catch (reason) {
      onFailure(messageOf(reason));
    }
  }, [interaction, instance, mountedSpec, startReader, stopReader, onFailure]);
  return { reader, startReader, stopReader };
}
