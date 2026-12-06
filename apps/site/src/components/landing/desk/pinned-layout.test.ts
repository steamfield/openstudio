/** The pin's viewport arithmetic without browser-specific keyboard or pinch emulation. */
import { describe, expect, test } from 'vitest';
import { focusedScroll, pinnedLayout, settledFieldScroll } from './pinned-layout';

const inspector = { top: 200, bottom: 600 };

describe('the pinned chart viewport', () => {
  test.each([
    {
      name: 'minimum height',
      height: 200,
      expected: { chartHeight: 120, bottom: 145, shown: false },
    },
    {
      name: 'middle height',
      height: 400,
      expected: { chartHeight: 200, bottom: 225, shown: true },
    },
    {
      name: 'maximum height',
      height: 812,
      expected: { chartHeight: 256, bottom: 281, shown: true },
    },
  ])('keeps the $name budget', ({ height, expected }) => {
    expect(
      pinnedLayout({ height, scale: 1, offsetLeft: 0, offsetTop: 0 }, 900, inspector, 25),
    ).toEqual({
      ...expected,
      transform: 'translate(0px, 0px)',
    });
  });

  test('keyboard panning moves the pin and both inspector boundaries by the viewport offsets', () => {
    const viewport = { height: 320, scale: 1, offsetLeft: 12, offsetTop: 150 };
    expect(
      [
        { top: 295, bottom: 700 },
        { top: 296, bottom: 700 },
        { top: 100, bottom: 295 },
        { top: 100, bottom: 296 },
      ].map((rect) => pinnedLayout(viewport, 812, rect, 25)),
    ).toEqual([
      { chartHeight: 120, transform: 'translate(12px, 150px)', bottom: 295, shown: true },
      { chartHeight: 120, transform: 'translate(12px, 150px)', bottom: 295, shown: false },
      { chartHeight: 120, transform: 'translate(12px, 150px)', bottom: 295, shown: false },
      { chartHeight: 120, transform: 'translate(12px, 150px)', bottom: 295, shown: true },
    ]);
  });

  test('pinch zoom preserves the chart budget and follows the visible viewport', () => {
    expect(
      pinnedLayout(
        { height: 320, scale: 2, offsetLeft: 24, offsetTop: 90 },
        640,
        { top: 300, bottom: 700 },
        25,
      ),
    ).toEqual({
      chartHeight: 256,
      transform: 'translate(24px, 90px)',
      bottom: 371,
      shown: true,
    });
  });

  test('fractional viewport changes in the same rounded screen pixel keep the same layout', () => {
    expect(
      [199.76, 199.8].map((height) =>
        pinnedLayout({ height, scale: 2, offsetLeft: 0, offsetTop: 0 }, 900, inspector, 25),
      ),
    ).toEqual([
      { chartHeight: 200, transform: 'translate(0px, 0px)', bottom: 225, shown: true },
      { chartHeight: 200, transform: 'translate(0px, 0px)', bottom: 225, shown: true },
    ]);
  });

  test('without a visual viewport the window height supplies an unpanned budget', () => {
    expect(pinnedLayout(null, 380, inspector, 25)).toEqual({
      chartHeight: 180,
      transform: 'translate(0px, 0px)',
      bottom: 205,
      shown: true,
    });
  });
});

describe('focused controls beside a panned viewport', () => {
  const layout = pinnedLayout(
    { height: 320, scale: 1, offsetLeft: 12, offsetTop: 150 },
    812,
    { top: 100, bottom: 700 },
    25,
  );
  test.each([
    { name: 'above', rect: { top: 120, bottom: 164 }, scroll: -175 },
    { name: 'straddling', rect: { top: 280.5, bottom: 324.5 }, scroll: -15 },
    { name: 'below', rect: { top: 295, bottom: 339 }, scroll: 0 },
  ])('moves a focused rect $name the visible pin line only as far as needed', ({
    rect,
    scroll,
  }) => {
    expect(focusedScroll(layout, rect)).toBe(scroll);
  });
  test('leaves focus alone when the pin is not shown', () => {
    expect(focusedScroll({ ...layout, shown: false }, { top: 120, bottom: 164 })).toBe(0);
  });
});

describe('text focus after a settled keyboard height', () => {
  const layout = pinnedLayout(
    { height: 450, scale: 1, offsetLeft: 12, offsetTop: 120 },
    844,
    { top: 500, bottom: 900 },
    25,
  );
  test.each([
    { name: 'low', rect: { top: 450 }, scroll: 47 },
    { name: 'covered', rect: { top: 280 }, scroll: -123 },
    { name: 'already in place', rect: { top: 403 }, scroll: 0 },
  ])('aligns a field $name even when the pin is hidden', ({ rect, scroll }) => {
    expect({ shown: layout.shown, scroll: settledFieldScroll(layout, rect) }).toEqual({
      shown: false,
      scroll,
    });
  });
});
