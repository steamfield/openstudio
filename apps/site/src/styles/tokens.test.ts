/**
 * Checks the color tokens in global.css against WCAG AA, reading the stylesheet the
 * site ships, so a token change that breaks contrast fails here before axe sees it.
 * @vitest-environment node
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Read from disk: a ?raw import of a .css file comes back empty under Vitest's CSS handling.
const css = readFileSync(fileURLToPath(new URL('./global.css', import.meta.url)), 'utf8');

type Tokens = Record<string, string>;

/** Every custom-property declaration in the first block matching `opener`. */
function declarationsIn(source: string, opener: RegExp): Tokens {
  const start = source.search(opener);
  if (start < 0) throw new Error(`Missing token block: ${opener}`);
  const body = source.slice(start, source.indexOf('}', start));
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value?.trim()]),
  );
}

/** Site colors, keyed without the Tailwind `color-` prefix. */
function tokensIn(opener: RegExp): Tokens {
  return Object.fromEntries(
    Object.entries(declarationsIn(css, opener))
      .filter(([name, value]) => /^(?:color-|brand-)/.test(name) && /^#[0-9a-f]{6}$/i.test(value))
      .map(([name, value]) => [name.replace(/^color-/, ''), value]),
  );
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) =>
    channel(Number.parseInt(hex.slice(at, at + 2), 16)),
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

const light = tokensIn(/@theme static \{/);
const dark = tokensIn(/\.dark \{/);
const noScriptDark = tokensIn(/:root:not\(\.light\) \{/);
const themes = [
  ['light', light],
  ['dark', dark],
] as const;

describe.each(themes)('the %s theme', (_name, tokens) => {
  const color = (name: string) => {
    const value = tokens[name];
    if (!value) throw new Error(`Token --color-${name} is missing`);
    return value;
  };

  it.each(
    ['ink', 'ink-2', 'muted', 'accent', 'warning', 'danger'].flatMap((text) => [
      [text, 'canvas'],
      [text, 'panel'],
    ]),
  )('%s on %s reaches 4.5:1', (text, surface) => {
    expect(contrast(color(text), color(surface))).toBeGreaterThanOrEqual(4.5);
  });

  it('accent-ink on the accent reaches 4.5:1', () => {
    expect(contrast(color('accent-ink'), color('accent'))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['canvas', 'panel'])('line-strong on %s reaches 3:1', (surface) => {
    expect(contrast(color('line-strong'), color(surface))).toBeGreaterThanOrEqual(3);
  });
});

describe('the no-JavaScript dark fallback', () => {
  it('carries the same tokens as the dark theme', () => {
    expect(noScriptDark).toEqual(dark);
  });
});

// The editor's tokens are the source; the site carries the same colors under
// Tailwind's `--color-` names, so the two products can't drift apart.
const editorCss = readFileSync(
  fileURLToPath(new URL('../../../web/src/styles/tokens.css', import.meta.url)),
  'utf8',
);
const SHARED = [
  'accent-wash',
  'canvas',
  'panel',
  'ink',
  'ink-2',
  'muted',
  'line',
  'line-control',
  'line-strong',
  'accent',
  'accent-ink',
  'warning',
  'danger',
];

/** The editor's value for each shared token inside the first block `opener` matches. */
function editorTokens(opener: RegExp): Tokens {
  const found = declarationsIn(editorCss, opener);
  return Object.fromEntries(SHARED.map((name) => [name, found[name] ?? 'missing']));
}

const siteShared = (tokens: Tokens) =>
  Object.fromEntries(SHARED.map((name) => [name, tokens[name] ?? 'missing']));

describe("the editor's tokens", () => {
  it('match the light theme', () => {
    expect(siteShared(light)).toEqual(editorTokens(/^:root \{/m));
  });

  it('match the dark theme', () => {
    expect(siteShared(dark)).toEqual(editorTokens(/^:root\[data-theme="dark"\] \{/m));
  });
});

// Duration and type intentionally retain the site's current rendered values.
const SHARED_SIZES = {
  'control-h': 'spacing-control',
  'control-h-touch': 'spacing-control-touch',
  icon: 'spacing-icon',
  'focus-ring': 'focus-ring',
};

describe("the editor's chrome sizes", () => {
  it('keep control and icon sizes relative to the browser default font', () => {
    const site = declarationsIn(css, /@theme static \{/);
    expect({
      control: site['spacing-control'],
      touch: site['spacing-control-touch'],
      icon: site['spacing-icon'],
    }).toEqual({ control: '1.75rem', touch: '2.75rem', icon: '1rem' });
  });

  it('match the site theme', () => {
    const editor = declarationsIn(editorCss, /^:root \{/m);
    const site = declarationsIn(css, /@theme static \{/);
    const pixelsAt16 = (value: string | undefined) =>
      value?.endsWith('rem') ? `${Number.parseFloat(value) * 16}px` : value;
    expect(
      Object.fromEntries(
        Object.entries(SHARED_SIZES).map(([name, siteName]) => [name, pixelsAt16(site[siteName])]),
      ),
    ).toEqual(Object.fromEntries(Object.keys(SHARED_SIZES).map((name) => [name, editor[name]])));
  });
});
