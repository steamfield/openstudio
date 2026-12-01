/**
 * `embed.js`: turns each div[data-openstudio] on a host page into a titled, borderless,
 * full-width iframe. data-openstudio-ready prevents duplicate mounts by subsequent loaders.
 */

/** The tallest finite positive height, in pixels, accepted from an embed frame. */
export const MAX_EMBED_HEIGHT = 10_000;

/** Adds the trailing slash required to resolve index.html beneath a folder URL. */
function withSlash(value: string): string {
  return `${value.replace(/\/+$/, '')}/`;
}

/**
 * Mounts every div[data-openstudio] not marked data-openstudio-ready. Its title becomes the
 * iframe title. Only openstudio:height messages from that iframe's window may resize it, with
 * a finite positive height at most MAX_EMBED_HEIGHT. Returns a function that stops listening
 * for height messages. @throws Never.
 */
export function loadEmbeds(root: Document = document): () => void {
  const frames: HTMLIFrameElement[] = [];
  for (const host of root.querySelectorAll<HTMLDivElement>(
    'div[data-openstudio]:not([data-openstudio-ready])',
  )) {
    const value = host.dataset.openstudio ?? '';
    try {
      if (!value.trim()) throw new Error('Expected a nonempty folder URL.');
      const base = new URL(value, root.baseURI);
      if (base.hash || value.includes('#'))
        throw new Error('Expected a folder URL without a hash.');
      const search = new URLSearchParams();
      for (const [key, param] of base.searchParams) {
        if (['plain', 'transparent', 'dark', 'static'].includes(key)) search.append(key, param);
      }
      base.search = '';
      const target = new URL('index.html', withSlash(base.href));
      target.search = search.toString();
      const frame = root.createElement('iframe');
      frame.src = target.href;
      frame.title = host.title || 'OpenStudio chart';
      frame.style.cssText = 'width:100%;border:0;display:block;';
      host.dataset.openstudioReady = '';
      host.replaceChildren(frame);
      frames.push(frame);
    } catch (cause) {
      console.error(`OpenStudio embed: invalid folder URL ${JSON.stringify(value)}.`, cause);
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
