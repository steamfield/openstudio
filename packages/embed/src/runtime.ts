/** The standalone embed page, using the same renderer as the editor. */
import { readEmbedDocument } from '@openstudio/core/embed-document';
import { type MountedVisualization, mountVisualization } from '@openstudio/mount';

/** The message the runtime posts to its parent frame whenever its height changes. */
export interface HeightMessage {
  type: 'openstudio:height';
  height: number;
}

/** Mounts the inline document, keeping the fallback on failure. @throws Never. */
export async function startEmbed(root: Document = document): Promise<void> {
  let mounted: MountedVisualization | undefined;
  let observer: ResizeObserver | undefined;
  let stopTheme: (() => void) | undefined;
  let logged = false;
  const report = (cause: unknown) => {
    if (logged) return;
    logged = true;
    console.error('OpenStudio embed:', cause);
  };
  const container = root.getElementById('openstudio-embed');
  const fallback = container ? [...container.childNodes] : [];
  const stage = root.createElement('div');
  try {
    const view = root.defaultView;
    if (!container || !view) throw new Error('Missing embed container or window.');
    const chart = readEmbedDocument(root.getElementById('openstudio-chart')?.textContent ?? '');
    root.body.style.margin = '0';
    stage.style.cssText = 'visibility:hidden;width:100%;';
    container.append(stage);
    let ready = false;
    let lastHeight = 0;
    const postHeight = () => {
      if (!ready) return;
      const height = Math.ceil(container.getBoundingClientRect().height);
      if (height <= 0 || height === lastHeight) return;
      lastHeight = height;
      const message: HeightMessage = { type: 'openstudio:height', height };
      view.parent.postMessage(message, '*');
    };
    mounted = mountVisualization(stage, chart.spec, {
      interaction: 'read',
      reader: false,
      darkMode: chart.darkMode,
      onDrawn: postHeight,
      onError: (message) => {
        if (!message) return;
        ready = false;
        container.replaceChildren(...fallback);
        report(new Error(message));
      },
    });
    await mounted.whenDrawn();
    stage.style.cssText = 'width:100%;';
    container.replaceChildren(stage);
    ready = true;
    observer = new ResizeObserver(postHeight);
    observer.observe(container);
    postHeight();
    if (chart.darkMode === 'auto') {
      const preference = view.matchMedia('(prefers-color-scheme: dark)');
      const redraw = () => mounted?.update(chart.spec);
      preference.addEventListener('change', redraw);
      stopTheme = () => preference.removeEventListener('change', redraw);
    }
    view.addEventListener(
      'pagehide',
      () => {
        stopTheme?.();
        observer?.disconnect();
        mounted?.destroy();
      },
      { once: true },
    );
  } catch (cause) {
    stopTheme?.();
    observer?.disconnect();
    mounted?.destroy();
    stage.remove();
    container?.replaceChildren(...fallback);
    report(cause);
  }
}

if (document.getElementById('openstudio-chart')) void startEmbed();
