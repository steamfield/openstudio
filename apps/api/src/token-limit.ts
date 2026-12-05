/** Counts wrong tokens per client address in public mode and blocks an address for a minute. */
import type { Context } from 'hono';
import type { Site } from './public-url';

/** Wrong-token bookkeeping shared by every token check in public mode. */
export interface TokenLimit {
  /** True when the address has had ten wrong tokens within the last minute. */
  blocked(address: string): boolean;
  /** Records one wrong token from the address. */
  failed(address: string): void;
}

/** Creates a limiter of ten wrong tokens a minute per address, holding at most 4096 addresses. */
export function createTokenLimit(_now: () => number): TokenLimit {
  throw new Error('not implemented');
}

/**
 * The address a request came from: the rightmost `X-Forwarded-For` entry when the site trusts
 * its proxy, otherwise the socket's remote address (`in-process` without a socket).
 */
export function clientAddress(_c: Context, _site: Site | undefined): string {
  throw new Error('not implemented');
}
