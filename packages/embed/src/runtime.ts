/**
 * The embed page script: reads #openstudio-chart and mounts into #openstudio-embed without
 * the reader. Keeps the fallback on failure and logs once with "OpenStudio embed:" and the
 * cause. Posts the content height to the parent at startup and whenever it changes.
 */
import type { EmbedDocument } from '@openstudio/core/embed-document';
import { DEFAULT_IMAGE_OPTIONS, imageSpec } from '@openstudio/core/export-options';
import { readEmbedDocument } from '@openstudio/core/read-embed-document';
import { type MountedVisualization, mountVisualization } from '@openstudio/mount';

/** The message posted to the parent frame whenever the embed's content height changes. */
export interface HeightMessage {
  type: 'openstudio:height';
  height: number;
}

/** Posts both fallback and drawn heights, including image loads, until stopped. */
function postHeights(container: HTMLElement, view: Window) {
  let lastHeight = 0;
  const post = () => {
    const height = Math.ceil(container.getBoundingClientRect().height);
    if (height <= 0 || height === lastHeight) return;
    lastHeight = height;
    const message: HeightMessage = { type: 'openstudio:height', height };
    view.parent.postMessage(message, '*');
  };
  const observer = new ResizeObserver(post);
  observer.observe(container);
  container.addEventListener('load', post, true);
  post();
  return {
    post,
    stop() {
      observer.disconnect();
      container.removeEventListener('load', post, true);
    },
  };
}

/** OpenChart resolves auto mode on draws; redraw when the system preference changes. */
function followTheme(
  view: Window,
  chart: EmbedDocument,
  mounted: MountedVisualization,
): () => void {
  if (chart.darkMode !== 'auto') return () => {};
  const preference = view.matchMedia('(prefers-color-scheme: dark)');
  const redraw = () => mounted.update(chart.spec);
  preference.addEventListener('change', redraw);
  return () => preference.removeEventListener('change', redraw);
}

/**
 * Reads the inline JSON in #openstudio-chart and mounts in #openstudio-embed. Its fallback
 * remains visible until whenDrawn resolves. A failed draw destroys the mount and restores the
 * fallback deliberately. Returns a stop function for the mount and all listeners; pagehide
 * does not tear it down, so a page restored from the back/forward cache keeps working.
 * @throws Never; failures log one "OpenStudio embed:" line with their cause.
 */
export async function startEmbed(root: Document = document): Promise<() => void> {
  let mounted: MountedVisualization | undefined;
  let heights: ReturnType<typeof postHeights> | undefined;
  let stopTheme = () => {};
  let failed = false;
  const container = root.getElementById('openstudio-embed');
  const fallback = container ? [...container.childNodes] : [];
  const stage = root.createElement('div');
  const stop = () => {
    stopTheme();
    heights?.stop();
    mounted?.destroy();
  };
  const fail = (cause: unknown) => {
    if (failed) return;
    failed = true;
    stopTheme();
    mounted?.destroy();
    container?.replaceChildren(...fallback);
    heights?.post();
    console.error('OpenStudio embed:', cause);
  };
  try {
    const view = root.defaultView;
    if (!container || !view) throw new Error('Missing embed container or window.');
    root.body.style.margin = '0';
    container.style.position = 'relative';
    heights = postHeights(container, view);
    const chart = readEmbedDocument(root.getElementById('openstudio-chart')?.textContent ?? '');
    const params = new URLSearchParams(view.location.search);
    chart.spec = imageSpec(chart.spec, {
      ...DEFAULT_IMAGE_OPTIONS,
      chartOnly: params.has('plain'),
      background: params.has('transparent') ? 'transparent' : 'theme',
    });
    if (params.has('dark')) chart.darkMode = 'force';
    if (params.has('static') && !('type' in chart.spec)) chart.spec.animation = false;
    if (params.has('transparent')) {
      root.documentElement.style.background = 'transparent';
      root.body.style.background = 'transparent';
    }
    stage.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;width:100%;';
    container.append(stage);
    mounted = mountVisualization(stage, chart.spec, {
      interaction: 'read',
      reader: false,
      darkMode: chart.darkMode,
      onDrawn: () => heights?.post(),
      onError: (message) => {
        if (message) fail(new Error(message));
      },
    });
    if (failed) {
      mounted.destroy();
      return stop;
    }
    await mounted.whenDrawn();
    if (failed) return stop;
    stage.style.cssText = `width:100%;${params.has('static') ? 'pointer-events:none;' : ''}`;
    container.replaceChildren(stage);
    if (chart.getTheData) {
      const link = root.createElement('a');
      link.href = 'data.csv';
      link.textContent = 'Get the data';
      link.style.cssText =
        'display:block;text-align:right;font:11px/14px Inter,sans-serif;padding:0 12px 12px;';
      container.append(link);
    }
    heights.post();
    stopTheme = followTheme(view, chart, mounted);
  } catch (cause) {
    fail(cause);
  }
  return stop;
}

if (document.getElementById('openstudio-chart')) void startEmbed();
