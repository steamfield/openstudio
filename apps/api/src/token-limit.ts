/** Per-client wrong-token budgets shared by the public editor and API. */
import type { Context } from 'hono';
import type { Site } from './public-url';
import type { AppEnv } from './router';

/** A fixed one-minute budget starting at an address's first failed token check. */
export interface TokenLimit {
  blocked(address: string): boolean;
  failed(address: string): void;
}

/** Creates a bounded budget of ten failures per address per minute. */
export function createTokenLimit(now: () => number): TokenLimit {
  const failures = new Map<string, { start: number; count: number }>();
  const current = (address: string) => {
    const entry = failures.get(address);
    if (entry && now() - entry.start < 60_000) return entry;
    failures.delete(address);
    return undefined;
  };
  return {
    blocked: (address) => (current(address)?.count ?? 0) >= 10,
    failed(address) {
      const entry = current(address);
      if (entry) entry.count++;
      else {
        if (failures.size >= 4096) failures.clear();
        failures.set(address, { start: now(), count: 1 });
      }
    },
  };
}

/** Uses the nearest forwarded client only when the configured proxy is trusted. */
export function clientAddress(c: Context<AppEnv>, site: Site | undefined): string {
  if (site?.trustProxy) {
    const forwarded = c.req
      .header('x-forwarded-for')
      ?.split(',')
      .map((part) => part.trim());
    const address = forwarded?.findLast((part) => part !== '');
    if (address) return address;
  }
  return c.env?.remoteAddress ?? 'in-process';
}
