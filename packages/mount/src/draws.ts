/** Draw notifications, font-aware waiters and their lifetime. */
import { messageOf } from '@openstudio/core/errors';
import type { MountOptions } from './index';

type Drawn = Parameters<NonNullable<MountOptions['onDrawn']>>[0];

/** Watches OpenChart's generation attribute and accepts explicit table draw signals. */
export function watchDraws(
  container: HTMLElement,
  options: Pick<MountOptions, 'onDrawn' | 'onError'> & {
    read(): Drawn | null;
    remeasure?: () => void;
  },
) {
  let stopped = false;
  let error: string | null = null;
  let measuredFaces = new Set<FontFace>();
  const { fonts, defaultView } = container.ownerDocument;
  const view = defaultView ?? window;
  const waiting = new Set<{ resolve(): void; reject(reason: Error): void }>();
  const failed = (reason: unknown) => {
    if (stopped) return;
    error = messageOf(reason);
    options.onError?.(error);
    for (const waiter of waiting) waiter.reject(new Error(error));
    waiting.clear();
  };
  const drawn = () => {
    if (stopped) return;
    try {
      const current = options.read();
      if (!current) return;
      if (options.remeasure)
        measuredFaces = new Set([...fonts].filter((face) => face.status === 'loaded'));
      if (!error) options.onError?.(null);
      options.onDrawn?.(current);
      for (const waiter of waiting) waiter.resolve();
      waiting.clear();
    } catch (reason) {
      failed(reason);
    }
  };
  const observer = new MutationObserver(drawn);
  observer.observe(container, { attributes: true, attributeFilter: ['data-oc-render-gen'] });
  const unquoted = (family: string) =>
    family
      .trim()
      .replace(/^(['"])(.*)\1$/, '$2')
      .toLowerCase();
  const loaded = (event: FontFaceSetLoadEvent) => {
    // HTML tables reflow themselves. OpenChart already reloads faces pending at its draw;
    // catch only newly available faces its cached watch could not have seen.
    if (stopped || container.dataset.ocFontsState === 'pending') return;
    const families = new Set(
      [...container.querySelectorAll('svg text')].flatMap((text) =>
        Array.from(
          view
            .getComputedStyle(text)
            .fontFamily.trim()
            .matchAll(/(?:^|,)\s*("[^"]*"|'[^']*'|[^,]+)/g),
          ([, family]) => unquoted(family),
        ),
      ),
    );
    if (
      event.fontfaces.some(
        (face) => !measuredFaces.has(face) && families.has(unquoted(face.family)),
      )
    )
      options.remeasure?.();
  };
  if (options.remeasure) fonts.addEventListener('loadingdone', loaded);
  return {
    drawn,
    failed,
    get error() {
      return error;
    },
    clearError() {
      error = null;
      options.onError?.(null);
    },
    async wait(redraw: () => void): Promise<void> {
      await fonts.ready;
      if (stopped) throw new Error('The visualization has been destroyed.');
      if (error) throw new Error(error);
      return new Promise<void>((resolve, reject) => {
        waiting.add({ resolve, reject });
        try {
          redraw();
        } catch (reason) {
          failed(reason);
        }
      });
    },
    stop() {
      stopped = true;
      observer.disconnect();
      if (options.remeasure) fonts.removeEventListener('loadingdone', loaded);
      for (const waiter of waiting)
        waiter.reject(new Error('The visualization has been destroyed.'));
      waiting.clear();
    },
  };
}
