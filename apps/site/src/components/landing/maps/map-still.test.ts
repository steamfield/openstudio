/**
 * The build-time map still: boundaries redrawn on the pixel grid, and the renderer's style element
 * folded into the root, since the page's CSP and the build's HTML checks refuse one inline.
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import { compactPaths } from './compact-paths';
import { MapStillError, mapStill } from './map-still';

/** An SVG holding one path with `d`. */
const withPath = (d: string) => `<svg><path d="${d}" fill="red"/></svg>`;

describe('compactPaths', () => {
  it('snaps points to whole pixels, drops repeats and straight-run points, and writes steps', () => {
    expect(compactPaths(withPath('M10.2,10.4L10.4,10.3L15.1,10.2L20,9.8L20.2,15.4L10,15Z'))).toBe(
      withPath('M10 10l10 0 0 5 -10 0z'),
    );
  });

  it('leaves out a closed ring smaller than a triangle, but keeps a region made only of those', () => {
    expect(compactPaths(withPath('M0,0L10,0L10,10ZM50.1,50.2L50.3,50.4Z'))).toBe(
      withPath('M0 0l10 0 0 10z'),
    );
    expect(compactPaths(withPath('M50.1,50.2L50.3,50.4L51,50Z'))).toBe(withPath('M50 50l1 0z'));
  });

  it('keeps a path with curves, arcs or relative commands as it is', () => {
    const curve = 'M0,0C1.5,2.5,3,4,5,6Z';
    const relative = 'M0.5,0.5l2.25,0l0,2.25z';
    expect(compactPaths(withPath(curve))).toBe(withPath(curve));
    expect(compactPaths(withPath(relative))).toBe(withPath(relative));
  });
});

describe('mapStill', () => {
  const render = [
    '<svg viewBox="0 0 10 10" class="oc-map" style="--oc-bg: #fff" role="group" id="m-oc-root">',
    '<defs><style>svg.oc-chart#m-oc-root, svg.oc-map#m-oc-root { --oc-font-family: "Inter Variable", Inter; --oc-title-size: 26px; }',
    'svg.oc-map#m-oc-root { direction: ltr; }',
    '#m-oc-root .oc-title { font-size: var(--oc-title-size); }</style></defs>',
    '<path d="M0.4,0.4L5.2,0.1L5,5Z"/></svg>',
  ].join('');

  it('folds the root rules into the style attribute, drops the element and compacts paths', () => {
    expect(mapStill(render)).toBe(
      [
        '<svg viewBox="0 0 10 10" class="oc-map" style="--oc-bg: #fff; --oc-font-family: \'Inter Variable\', Inter; --oc-title-size: 26px; direction: ltr;" role="group" id="m-oc-root">',
        '<defs></defs>',
        '<path d="M0 0l5 0 0 5z"/></svg>',
      ].join(''),
    );
  });

  it('refuses a render without the style element it folds', () => {
    expect(() => mapStill('<svg id="m-oc-root" style=""></svg>')).toThrow(
      new MapStillError('The static map render has no root id or style element to fold.'),
    );
  });
});
