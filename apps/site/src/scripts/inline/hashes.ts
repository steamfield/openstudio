/**
 * The CSP hash of every inline script the site writes: the theme script and the
 * reveal gate. astro.config.mjs passes these to Astro's CSP, which hashes only the
 * scripts it bundles itself; tests/build.test.ts fails on an inline script whose
 * hash is missing from a page's policy.
 */
import { createHash } from 'node:crypto';
import { revealGateHash } from '@steamfield/ui/reveal';
import { themeScript } from './theme';

/** A CSP source for a script body: `sha256-<base64>`. */
export function scriptHash(body: string): `sha256-${string}` {
  return `sha256-${createHash('sha256').update(body).digest('base64')}`;
}

export const inlineScriptHashes: `sha256-${string}`[] = [
  scriptHash(themeScript),
  revealGateHash.replace(/^'|'$/g, '') as `sha256-${string}`,
];
