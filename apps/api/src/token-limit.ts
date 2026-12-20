/** Per-client wrong-token budgets shared by the public editor and API. */
import type { Context } from 'hono';
import type { Site } from './public-url';
import type { AppEnv } from './router';
import { matchesToken, tokenDigest } from './token';

/** A fixed one-minute budget starting at an address's first failed token check. */
export interface TokenLimit {
  blocked(address: string): boolean;
  /** Records a distinct credential; propagates errors from the event reporter. */
  failed(address: string, credential: string): void;
}

/** Creates a bounded budget of ten distinct wrong credentials per address per minute. */
export function createTokenLimit(
  now: () => number,
  report?: (event: { kind: 'wrong-token' | 'limited'; address: string }) => void,
): TokenLimit {
  const failures = new Map<string, { start: number; digests: Set<string> }>();
  const current = (address: string) => {
    const entry = failures.get(address);
    if (entry && now() - entry.start < 60_000) return entry;
    failures.delete(address);
    return undefined;
  };
  return {
    blocked: (address) => (current(address)?.digests.size ?? 0) >= 10,
    failed(address, credential) {
      let entry = current(address);
      if (entry?.digests.size === 10) return;
      if (!entry) {
        if (failures.size >= 4096) failures.clear();
        entry = { start: now(), digests: new Set() };
        failures.set(address, entry);
      }
      const digest = tokenDigest(credential);
      if (entry.digests.has(digest)) return;
      entry.digests.add(digest);
      if (entry.digests.size === 1) report?.({ kind: 'wrong-token', address });
      if (entry.digests.size === 10) report?.({ kind: 'limited', address });
    },
  };
}

/** Uses the nearest forwarded client only when the configured proxy is trusted. */
export function clientAddress(c: Context<AppEnv>, site: Site | undefined): string {
  if (site?.originSecret) {
    const visitor = c.req.header('x-openstudio-client-ip');
    if (
      visitor &&
      matchesToken(c.req.header('x-openstudio-origin'), Buffer.from(site.originSecret))
    )
      return visitor;
    return c.env?.remoteAddress ?? 'in-process';
  }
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
