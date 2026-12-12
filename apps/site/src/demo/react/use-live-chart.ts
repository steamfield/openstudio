/**
 * A landing island's live chart: mounted through `mountVisualization` once the
 * entrance around the island has finished by default, so OpenChart's own
 * entrance plays where the reader can see it. Each new spec updates the chart
 * in place so OpenChart's transition plays. Nothing here moves, fades or
 * overlays the chart. A null spec removes the chart; a spec of another kind
 * (a table after a chart) mounts fresh, since the two can't share a renderer.
 *
 * A theme change recolors a read-only chart in place. A chart the reader
 * selects or edits on mounts again, without its entrance and keeping the
 * selected part, because mount reads the selection color (the page's accent)
 * only when it mounts.
 *
 * When a font face finishes loading, the chart draws its current spec again without
 * an entrance, so text first measured in a fallback face takes the loaded face's metrics.
 *
 * The host's size is the island's: the data demo gives it no height, as the
 * embed runtime does, so OpenChart draws the figure as tall as its chrome
 * needs; the hero desk, refine and annotate give it a fixed one. Either way the
 * island reserves the room up front with a build-time still.
 *
 * `settle` is the island's handler for the pointer player's `settle()` step:
 * it resolves once the latest spec has drawn, failed or been removed and the
 * island has rendered that state, so its live host is visible to the player.
 * OpenChart's stylesheet is loaded once for the page, in pages/index.astro.
 */
import type { EditTransaction, ElementRef } from '@opendata-ai/openchart-core';
import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePageDark } from '../../components/shared/page-theme';
import {
  type MountedVisualization,
  type MountOptions,
  mountVisualization,
  type SupportedSpec,
} from '../../lib/studio-demo';
import { whenEntranceEnded } from '../player/stage';

/** Whether the live chart has drawn the current spec, is still to, or failed to draw. */
export type LiveChartState = 'waiting' | 'drawn' | 'failed';

/** How the chart behaves and whom it tells. Callbacks may change on every render. */
export type LiveChartOptions = {
  /** Names the island in a logged draw failure: "The <label> chart did not draw". */
  label: string;
  /** Wait for the reveal entrance by default; false mounts as soon as the host and spec exist. */
  waitForEntrance?: boolean;
  /** Read by default; refine selects parts and annotate edits them. */
  interaction?: MountOptions['interaction'];
  /** The part drawn as selected when the chart mounts. */
  selectedElement?: ElementRef | null;
  onSelect?: (element: ElementRef) => void;
  onDeselect?: (element: ElementRef | null) => void;
  onEdit?: (transaction: EditTransaction) => void;
};

/** What an island reads from its live chart. */
export type LiveChart = {
  state: LiveChartState;
  /**
   * Resolves once the latest spec has drawn, failed or been removed and the island
   * has rendered that state; at once when nothing is pending.
   */
  settle: () => Promise<void>;
  /** The mounted chart, for an island that selects, replays or measures it; null until it mounts. */
  chart: RefObject<MountedVisualization | null>;
  /** Counts draws, so anything measured over the chart can measure again after each one. */
  draws: number;
};

/** True once the reveal entrance around `host` has finished; at once when there is none. */
function useEntranceEnded(host: RefObject<HTMLElement | null>, wait: boolean): boolean {
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    const element = host.current;
    if (!wait || !element) return;
    const watching = new AbortController();
    whenEntranceEnded(element, watching.signal).then(() => {
      if (!watching.signal.aborted) setEnded(true);
    });
    return () => watching.abort();
  }, [host, wait]);
  return !wait || ended;
}

/** The kind of renderer `spec` needs. */
function kindOf(spec: SupportedSpec): string {
  return 'type' in spec ? spec.type : 'chart';
}

/** `spec` with OpenChart's entrance off, for a chart mounted again in place. */
function stillSpec(spec: SupportedSpec): SupportedSpec {
  return { ...spec, animation: false } as SupportedSpec;
}

/** The page's accent, for the selection OpenChart draws (mount reads no site CSS). */
function accentOf(element: HTMLElement): string | undefined {
  return getComputedStyle(element).getPropertyValue('--color-accent').trim() || undefined;
}

/**
 * Has the browser lay out every wrapped SVG text in `element` again. In the built site WebKit
 * leaves a title's lines unpainted after OpenChart draws them, so a title vanished on iPhones
 * as soon as it wrapped; setting a line's own `x` again is enough to bring them back.
 */
function layOutWrappedText(element: HTMLElement) {
  for (const line of element.querySelectorAll('text > tspan:first-child')) {
    const x = line.getAttribute('x');
    if (x !== null) line.setAttribute('x', x);
  }
}

/**
 * Draws `spec` into `host`, or nothing while it is null.
 *
 * @param host The element OpenChart draws into. Render it from the island's first render on.
 * @param spec The spec from `specFor`; keep its identity until the project changes.
 */
export function useLiveChart(
  host: RefObject<HTMLElement | null>,
  spec: SupportedSpec | null,
  options: LiveChartOptions,
): LiveChart {
  const ready = useEntranceEnded(host, options.waitForEntrance ?? true);
  const dark = usePageDark();
  const [draw, setDraw] = useState<{ state: LiveChartState; draws: number }>({
    state: 'waiting',
    draws: 0,
  });
  const chart = useRef<MountedVisualization | null>(null);
  const drawing = useRef(spec !== null);
  const renderingSpec = useRef<SupportedSpec | null>(null);
  const waiters = useRef<(() => void)[]>([]);
  const latest = useRef({ options, dark, spec });
  useLayoutEffect(() => {
    latest.current = { options, dark, spec };
  });

  // A committed spec is pending even while the entrance or the mount effect is still waiting.
  useLayoutEffect(() => {
    drawing.current = spec !== null;
  }, [spec]);

  /** Lets every waiting `settle` go once the latest spec drew, failed or was removed. */
  const release = useCallback(() => {
    // An earlier draw can finish between committing a new spec and handing it to the renderer.
    if (latest.current.spec !== null && latest.current.spec !== renderingSpec.current) return;
    drawing.current = false;
    for (const resolve of waiters.current.splice(0)) resolve();
  }, []);

  // The island must reveal its live host before a waiting script can find its controls.
  // This effect depends on onDrawn and non-null onError always creating a new draw
  // object, even when its fields repeat. Those updates must stay unconditional
  // so every completion releases waiters after the island renders its state.
  useLayoutEffect(() => {
    if (draw.state !== 'waiting') release();
  }, [draw, release]);

  // The part the chart last reported selected, for an island that doesn't pass `selectedElement`.
  const chartSelection = useRef<ElementRef | null>(null);
  // The theme the mounted chart shows.
  const chartDark = useRef(dark);

  /** Mounts `drawSpec` into `element` in the current theme, accent and selection. */
  const mountChart = useCallback((element: HTMLElement, drawSpec: SupportedSpec) => {
    const { options: mountWith, dark: mountDark } = latest.current;
    chartDark.current = mountDark;
    let logged = false;
    return mountVisualization(element, drawSpec, {
      darkMode: mountDark ? 'force' : 'off',
      interaction: mountWith.interaction ?? 'read',
      reader: false,
      selectionColor: accentOf(element),
      selectedElement:
        mountWith.selectedElement !== undefined
          ? mountWith.selectedElement
          : chartSelection.current,
      onSelect: (selected) => {
        chartSelection.current = selected;
        latest.current.options.onSelect?.(selected);
      },
      onDeselect: (deselected) => {
        chartSelection.current = null;
        latest.current.options.onDeselect?.(deselected);
      },
      onEdit: (transaction) => latest.current.options.onEdit?.(transaction),
      onDrawn: () => {
        layOutWrappedText(element);
        setDraw((before) => ({ state: 'drawn', draws: before.draws + 1 }));
      },
      onError: (message) => {
        if (message === null) return;
        if (!logged)
          console.error(`The ${latest.current.options.label} chart did not draw: ${message}`);
        logged = true;
        // A failed draw ends the wait too; the still stays and the demo carries on.
        setDraw((before) => ({ ...before, state: 'failed' }));
      },
    });
  }, []);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    if (spec === null) {
      renderingSpec.current = null;
      chart.current?.destroy();
      chart.current = null;
      release();
      setDraw((before) => (before.state === 'waiting' ? before : { ...before, state: 'waiting' }));
      return;
    }
    if (!ready) return;
    renderingSpec.current = spec;
    drawing.current = true;
    if (chart.current?.kind === kindOf(spec)) {
      chart.current.update(spec);
      return;
    }
    chart.current?.destroy();
    chart.current = mountChart(element, spec);
  }, [host, ready, spec, release, mountChart]);

  useEffect(
    () => () => {
      chart.current?.destroy();
      chart.current = null;
      latest.current.spec = null;
      release();
    },
    [release],
  );

  useEffect(() => {
    const mounted = chart.current;
    const element = host.current;
    const drawn = renderingSpec.current;
    if (!mounted || chartDark.current === dark) return;
    chartDark.current = dark;
    const interactive = (latest.current.options.interaction ?? 'read') !== 'read';
    if (!interactive || !element || !drawn) {
      mounted.setDarkMode(dark ? 'force' : 'off');
      return;
    }
    // Mount takes the selection color only when it mounts, so an interactive chart mounts
    // again to pick up the new theme's accent; without its entrance, which played already.
    mounted.destroy();
    drawing.current = true;
    chart.current = mountChart(element, kindOf(drawn) === 'chart' ? stillSpec(drawn) : drawn);
  }, [host, dark, mountChart]);

  // OpenChart measures text when it draws, so a chart drawn while a face was still loading keeps
  // the fallback's metrics (labels misplaced, one thinned away) until something redraws it.
  useEffect(() => {
    const fonts = document.fonts;
    const remeasure = () => {
      const drawn = renderingSpec.current;
      if (!chart.current || !drawn) return;
      chart.current.update(kindOf(drawn) === 'chart' ? stillSpec(drawn) : drawn);
    };
    fonts.addEventListener('loadingdone', remeasure);
    return () => fonts.removeEventListener('loadingdone', remeasure);
  }, []);

  const settle = useCallback(async () => {
    // The change that set a new spec commits its redraw on React's schedule; give it a frame.
    await new Promise(requestAnimationFrame);
    if (!drawing.current) return;
    await new Promise<void>((resolve) => waiters.current.push(resolve));
  }, []);

  return { ...draw, settle, chart };
}
