/**
 * The CSP hash of everything the site writes inline itself: the theme script, the
 * reveal gate and the landing page's legacy-hash forwarder, the cascade layer
 * order style, and the hover style OpenChart writes into an editable chart. astro.config.mjs passes these
 * to Astro's CSP, which hashes only the scripts and styles it bundles itself;
 * tests/build.test.ts fails on an inline script or style whose hash is missing from
 * a page's policy.
 */
import { createHash } from 'node:crypto';
import { revealGateHash } from '@steamfield/ui/reveal';
import { legacyHashScript } from '../legacy-hash';
import { layerOrderStyle } from './layer-order';
import { openchartHoverStyle } from './openchart-hover';
import { themeScript } from './theme';

/** A CSP source for an inline script or style body: `sha256-<base64>`. */
export function inlineHash(body: string): `sha256-${string}` {
  return `sha256-${createHash('sha256').update(body).digest('base64')}`;
}

export const inlineScriptHashes: `sha256-${string}`[] = [
  inlineHash(themeScript),
  inlineHash(legacyHashScript),
  revealGateHash.replace(/^'|'$/g, '') as `sha256-${string}`,
];

export const inlineStyleHashes: `sha256-${string}`[] = [
  inlineHash(layerOrderStyle),
  inlineHash(openchartHoverStyle),
];
