/** Draw notifications, font-aware waiters and their lifetime. */
import { messageOf } from '@openstudio/core/errors';
import type { MountOptions } from './index';

type Drawn = Parameters<NonNullable<MountOptions['onDrawn']>>[0];

/** Watches OpenChart's generation attribute and accepts explicit table draw signals. */
export function watchDraws(
  container: HTMLElement,
  options: Pick<MountOptions, 'onDrawn' | 'onError'> & { read(): Drawn | null },
) {
  let stopped = false;
  let error: string | null = null;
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
      await document.fonts.ready;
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
      for (const waiter of waiting)
        waiter.reject(new Error('The visualization has been destroyed.'));
      waiting.clear();
    },
  };
}
