/** The classic host-page script for responsive OpenStudio frames. */
export const MAX_EMBED_HEIGHT = 10_000;

/** Mounts unclaimed hosts and returns a listener cleanup. @throws Never. */
export function loadEmbeds(root: Document = document): () => void {
  const frames: HTMLIFrameElement[] = [];
  for (const host of root.querySelectorAll<HTMLDivElement>(
    'div[data-openstudio]:not([data-openstudio-ready])',
  )) {
    try {
      const value = host.dataset.openstudio ?? '';
      const base = new URL(`${value.replace(/\/+$/, '')}/`, root.baseURI);
      const frame = root.createElement('iframe');
      frame.src = new URL('index.html', base).href;
      frame.title = host.title || 'OpenStudio chart';
      frame.style.cssText = 'width:100%;border:0;display:block;';
      host.dataset.openstudioReady = '';
      host.replaceChildren(frame);
      frames.push(frame);
    } catch (cause) {
      console.error('OpenStudio embed:', cause);
    }
  }
  const resize = (event: MessageEvent<unknown>) => {
    const data = event.data;
    if (
      !data ||
      typeof data !== 'object' ||
      !('type' in data) ||
      data.type !== 'openstudio:height' ||
      !('height' in data) ||
      typeof data.height !== 'number' ||
      !Number.isFinite(data.height) ||
      data.height <= 0 ||
      data.height > MAX_EMBED_HEIGHT
    )
      return;
    const frame = frames.find((candidate) => candidate.contentWindow === event.source);
    if (frame) frame.style.height = `${data.height}px`;
  };
  root.defaultView?.addEventListener('message', resize);
  return () => root.defaultView?.removeEventListener('message', resize);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => loadEmbeds(), { once: true });
} else {
  loadEmbeds();
}
