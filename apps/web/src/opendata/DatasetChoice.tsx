/** Shares the open draft's public-data destination with the independently mounted assistant. */
import { type ReactNode, useLayoutEffect, useSyncExternalStore } from 'react';
import { Button } from '../ui';

const changes = new EventTarget();
let destination: string | null | undefined;

function subscribe(changed: () => void) {
  changes.addEventListener('change', changed);
  return () => changes.removeEventListener('change', changed);
}

function publish(href: typeof destination) {
  destination = href;
  changes.dispatchEvent(new Event('change'));
}

/** Publishes only the open chart's link, null for read-only, or undefined outside a waiting draft. */
export function useDraftDestination(href: typeof destination) {
  useLayoutEffect(() => {
    publish(href);
    return () => publish(undefined);
  }, [href]);
}

/** The current draft link, absent for a read-only chart or a chart with a request. */
export function useDraftLink() {
  return useSyncExternalStore(subscribe, () => destination);
}

/** The action shown in place of ordinary chat, or undefined when the chart takes requests. */
export function useDatasetChoice(): ReactNode | undefined {
  const href = useDraftLink();
  if (href === undefined) return undefined;
  return (
    <div className="grid justify-items-start gap-3 p-4">
      <p className="type-body text-ink-2">This chart is waiting for data.</p>
      {href && <Button href={href}>Search public data</Button>}
    </div>
  );
}
