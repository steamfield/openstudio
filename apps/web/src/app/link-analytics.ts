/** Counts chart links on the hosted editor without identifying a visitor or reading a chart. */

import type { ChartLinkReason } from '@openstudio/core/chart-link/errors';
import type { linkForm } from '@openstudio/core/chart-link/read-link';

const HOSTED_ORIGIN = 'https://studio.steamfield.io';
const DEFAULT_HOST = 'https://us.i.posthog.com';

interface LinkOpened {
  source: string | undefined;
  includeReferrer?: boolean;
  form: ReturnType<typeof linkForm>;
  outcome: 'opened' | ChartLinkReason | 'refused' | 'limit' | 'unexpected';
}

let firstLink = true;

/** Reserves the page referrer before decompression can let another link finish first. */
export function claimLinkReferrer(): boolean {
  if (!firstLink) return false;
  firstLink = false;
  return true;
}

function referrerHost(): string | undefined {
  if (!URL.canParse(document.referrer)) return undefined;
  const { host } = new URL(document.referrer);
  return host && host !== location.host ? host : undefined;
}

/** Sends one anonymous event. A blocked request never changes the result of opening a link. */
export async function reportLinkOpened(
  { source, form, outcome, includeReferrer = claimLinkReferrer() }: LinkOpened,
  send = globalThis.fetch,
): Promise<void> {
  const key = import.meta.env.VITE_POSTHOG_KEY;
  if (!key || location.origin !== HOSTED_ORIGIN) return;
  const host = import.meta.env.VITE_POSTHOG_HOST || DEFAULT_HOST;
  try {
    await send(new URL('/i/v0/e/', host), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
      body: JSON.stringify({
        api_key: key,
        event: 'chart_link_opened',
        distinct_id: crypto.randomUUID(),
        properties: {
          $process_person_profile: false,
          $geoip_disable: true,
          site: 'openstudio',
          link_source: source ?? 'none',
          link_form: form,
          outcome,
          referrer_host: includeReferrer ? referrerHost() : undefined,
        },
      }),
    });
  } catch {
    // Analytics is optional. Even a synchronous refusal by a blocker is silent.
  }
}
