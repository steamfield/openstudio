/**
 * The embed page script: reads #openstudio-chart and mounts into #openstudio-embed without
 * the reader. Keeps the fallback on failure and logs once with "OpenStudio embed:" and the
 * cause. Posts the content height to the parent at startup and whenever it changes. A hosted
 * page's footer stays below the chart through the draw, a failure and the data link. A page
 * with no chart document (the panel left after an unpublish) only reports its height.
 */
import type { EmbedDocument } from '@openstudio/core/embed-document';
import { DATA_LINK_ROW_HEIGHT } from '@openstudio/core/embed-folder';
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

/** Match the chart paper and place the link beside a source when there is room. */
function styleDataLink(container: HTMLElement, stage: HTMLElement, mounted?: MountedVisualization) {
  const link = container.querySelector<HTMLAnchorElement>('a[data-embed-data]');
  if (!link) return;
  const colors = mounted?.colors;
  if (!colors) return;
  link.style.color = colors.neutral.secondary;
  link.style.background = colors.background;
  link.style.cssText += ';position:static;display:block;text-align:right;padding:0 12px 12px;';
  const source = stage.querySelector('.oc-source');
  if (!source) return;
  const sourceBox = source.getBoundingClientRect();
  const box = container.getBoundingClientRect();
  link.style.display = 'inline-block';
  const width = link.getBoundingClientRect().width;
  if (sourceBox.right + 12 <= box.right - width) {
    link.style.position = 'absolute';
    link.style.right = '0';
    link.style.top = `${sourceBox.top - box.top}px`;
    link.style.paddingBottom = '0';
  } else {
    link.style.display = 'block';
  }
}

/** Applies reader URL options to the document before mounting. */
function readParams(view: Window, root: Document, chart: EmbedDocument): URLSearchParams {
  const params = new URLSearchParams(view.location.search);
  chart.spec = imageSpec(chart.spec, {
    ...DEFAULT_IMAGE_OPTIONS,
    chartOnly: params.has('plain'),
    background: params.has('transparent') ? 'transparent' : 'theme',
  });
  if (params.has('dark')) chart.darkMode = 'force';
  if (params.has('static')) chart.spec.animation = false;
  if (params.has('transparent')) {
    root.documentElement.style.background = 'transparent';
    root.body.style.background = 'transparent';
  }
  return params;
}

/** Stops plot hover for static charts and maps while keeping table controls usable. */
function blockHover(stage: HTMLElement, chart: EmbedDocument, params: URLSearchParams) {
  if (!params.has('static') || ('type' in chart.spec && chart.spec.type === 'table')) return;
  const plot = stage.querySelector('svg');
  if (plot) plot.style.pointerEvents = 'none';
}

/** Adds the CSV download beneath the figure, above any footer, after a successful draw. */
function addDataLink(root: Document, container: HTMLElement, footer: Node | null) {
  const link = root.createElement('a');
  link.href =
    root
      .querySelector<HTMLLinkElement>('link[rel=alternate][type="text/csv"]')
      ?.getAttribute('href') ?? 'data.csv';
  link.style.cssText = `display:block;text-align:right;font:11px/14px Inter,sans-serif;box-sizing:border-box;height:${DATA_LINK_ROW_HEIGHT}px;padding:0 12px 12px;`;
  link.download = 'data.csv';
  link.dataset.embedData = '';
  link.textContent = 'Get the data';
  container.insertBefore(link, footer);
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
  let stopControls = () => {};
  let stopTheme = () => {};
  let failed = false;
  const container = root.getElementById('openstudio-embed');
  // A hosted page's footer is not part of the fallback: it stays after the chart draws.
  const footer = container?.querySelector(':scope > [data-openstudio-footer]') ?? null;
  const kept = footer ? [footer] : [];
  const fallback = container ? [...container.childNodes].filter((node) => node !== footer) : [];
  const stage = root.createElement('div');
  const stop = () => {
    stopControls();
    stopTheme();
    heights?.stop();
    mounted?.destroy();
  };
  const fail = (cause: unknown) => {
    if (failed) return;
    failed = true;
    stopControls();
    stopTheme();
    mounted?.destroy();
    container?.replaceChildren(...fallback, ...kept);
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
    const params = readParams(view, root, chart);
    // OpenChart styles a map's host `height:100%`, which on this absolute stage is the fallback
    // image's height. A map would then be drawn to that fixed height instead of by its width, and
    // at 320 px a choropleth's title and legend leave too little room and the draw fails.
    stage.style.cssText =
      'position:absolute;left:0;top:0;visibility:hidden;width:100%;height:auto;';
    // Sequence endpoints are measured together. Resolve the page's chart fonts
    // before OpenChart captures any of those layouts, even under manual start.
    if (chart.sequence && !params.has('static')) {
      const results = await Promise.allSettled([...root.fonts].map((face) => face.load()));
      for (const result of results)
        if (result.status === 'rejected')
          console.warn('OpenStudio embed: font unavailable', result.reason);
    }
    container.insertBefore(stage, footer);
    mounted = mountVisualization(stage, chart.spec, {
      sequence: params.has('static') ? undefined : chart.sequence,
      interaction: 'read',
      reader: false,
      darkMode: chart.darkMode,
      onDrawn: () => {
        blockHover(stage, chart, params);
        styleDataLink(container, stage, mounted);
        heights?.post();
      },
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
    stage.style.cssText = 'width:100%;';
    container.replaceChildren(stage, ...kept);
    if (mounted.sequence) {
      const { addControls } = await import('./controls');
      if (failed) return stop;
      stopControls = addControls(container, chart, mounted.sequence);
      // The controls append themselves at the end; the footer belongs under them.
      if (footer) container.append(footer);
    }
    if (chart.getTheData) {
      addDataLink(root, container, footer);
      styleDataLink(container, stage, mounted);
    }
    heights.post();
    stopTheme = followTheme(view, chart, mounted);
  } catch (cause) {
    fail(cause);
  }
  return stop;
}

/**
 * Reports #openstudio-embed's height to the parent frame on a page with no chart to draw. Returns
 * a function that stops reporting. @throws Never.
 */
export function reportHeight(root: Document = document): () => void {
  const container = root.getElementById('openstudio-embed');
  const view = root.defaultView;
  if (!container || !view) return () => {};
  return postHeights(container, view).stop;
}

if (document.getElementById('openstudio-chart')) void startEmbed();
else reportHeight();
