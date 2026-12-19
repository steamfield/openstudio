/** The pin's viewport arithmetic without browser-specific keyboard or pinch emulation. */
import { describe, expect, test } from 'vitest';
import {
  focusedScroll,
  pinnedChartHeight,
  pinnedLayout,
  settledFieldScroll,
  viewportScreenHeight,
} from './pinned-layout';

const inspector = { top: 200, bottom: 600 };

test('screen height stays flat across pinch scale one and two', () => {
  expect(
    [
      { height: 812, scale: 1, offsetLeft: 0, offsetTop: 0 },
      { height: 406, scale: 2, offsetLeft: 24, offsetTop: 90 },
    ].map((viewport) => viewportScreenHeight(viewport, 812)),
  ).toEqual([812, 812]);
});

test('the keyboard changes screen height even while chart height stays clamped', () => {
  expect(
    [
      { height: 812, scale: 1, offsetLeft: 0, offsetTop: 0 },
      { height: 480, scale: 1, offsetLeft: 0, offsetTop: 120 },
      { height: 240, scale: 2, offsetLeft: 12, offsetTop: 120 },
      { height: 406, scale: 2, offsetLeft: 12, offsetTop: 0 },
    ].map((viewport) => ({
      screen: viewportScreenHeight(viewport, 812),
      chart: pinnedChartHeight(viewport, 812),
    })),
  ).toEqual([
    { screen: 812, chart: 256 },
    { screen: 480, chart: 256 },
    { screen: 480, chart: 256 },
    { screen: 812, chart: 256 },
  ]);
});

describe('the pinned chart height budget', () => {
  test.each([
    { name: 'minimum height', height: 200, expected: 120 },
    { name: 'middle height', height: 400, expected: 200 },
    { name: 'maximum height', height: 812, expected: 256 },
  ])('keeps the $name budget', ({ height, expected }) => {
    expect(pinnedChartHeight({ height, scale: 1, offsetLeft: 0, offsetTop: 0 }, 900)).toBe(
      expected,
    );
  });

  test('pinch zoom preserves the chart budget in screen pixels', () => {
    expect(pinnedChartHeight({ height: 320, scale: 2, offsetLeft: 24, offsetTop: 90 }, 640)).toBe(
      256,
    );
  });

  test('fractional viewport changes in the same rounded screen pixel keep the same height', () => {
    expect(
      [199.76, 199.8].map((height) =>
        pinnedChartHeight({ height, scale: 2, offsetLeft: 0, offsetTop: 0 }, 900),
      ),
    ).toEqual([200, 200]);
  });

  test('without a visual viewport the window height supplies the budget', () => {
    expect(pinnedChartHeight(null, 380)).toBe(180);
  });
});

describe('the pinned chart viewport', () => {
  test.each([
    { space: 'layout viewport', bottom: 295 },
    { space: 'visual viewport', bottom: 145 },
  ])('uses the pin rect for all four inspector boundaries in $space space', ({ bottom }) => {
    const viewport = { height: 320, scale: 1, offsetLeft: 12, offsetTop: 150 };
    expect(
      [
        { top: bottom, bottom: 700 },
        { top: bottom + 1, bottom: 700 },
        { top: 100, bottom },
        { top: 100, bottom: bottom + 1 },
      ].map((rect) => pinnedLayout(viewport, rect, { bottom })),
    ).toEqual([
      { transform: 'translate(12px, 150px)', bottom, shown: true },
      { transform: 'translate(12px, 150px)', bottom, shown: false },
      { transform: 'translate(12px, 150px)', bottom, shown: false },
      { transform: 'translate(12px, 150px)', bottom, shown: true },
    ]);
  });

  test('pinch panning follows the viewport offsets and the measured box', () => {
    expect(
      pinnedLayout(
        { height: 320, scale: 2, offsetLeft: 24, offsetTop: 90 },
        { top: 200, bottom: 700 },
        { bottom: 281 },
      ),
    ).toEqual({ transform: 'translate(24px, 90px)', bottom: 281, shown: true });
  });

  test('without a visual viewport the pin has no translation', () => {
    expect(pinnedLayout(null, inspector, { bottom: 205 })).toEqual({
      transform: 'translate(0px, 0px)',
      bottom: 205,
      shown: true,
    });
  });
});

describe('focused controls beside a panned viewport', () => {
  const layout = pinnedLayout(
    { height: 320, scale: 1, offsetLeft: 12, offsetTop: 150 },
    { top: 100, bottom: 700 },
    { bottom: 295 },
  );
  test.each([
    { name: 'above', rect: { top: 120, bottom: 164 }, scroll: -175 },
    { name: 'straddling', rect: { top: 280.5, bottom: 324.5 }, scroll: -15 },
    { name: 'below', rect: { top: 295, bottom: 339 }, scroll: 0 },
  ])(
    'moves a focused rect $name the visible pin line only as far as needed',
    ({ rect, scroll }) => {
      expect(focusedScroll(layout, rect)).toBe(scroll);
    },
  );
  test('leaves focus alone when the pin is not shown', () => {
    expect(focusedScroll({ ...layout, shown: false }, { top: 120, bottom: 164 })).toBe(0);
  });
});

describe('text focus after a settled keyboard height', () => {
  const layout = pinnedLayout(
    { height: 450, scale: 1, offsetLeft: 12, offsetTop: 120 },
    { top: 500, bottom: 900 },
    { bottom: 395 },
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

/** Safari can pan its layout viewport without changing the pin's rect-space top. */
test('a settled field and the hidden pin use visual rects despite a 330px layout offset', () => {
  const viewport = { height: 369, scale: 1, offsetLeft: 12, offsetTop: 330 };
  const box = { bottom: 194 };
  const inspector = { top: 270, bottom: 600 };
  const before = pinnedLayout(viewport, inspector, box);
  const scroll = settledFieldScroll(before, { top: 345 });
  const after = pinnedLayout(
    viewport,
    { top: inspector.top - scroll, bottom: inspector.bottom - scroll },
    box,
  );
  expect({ before, scroll, after, fieldTop: 345 - scroll }).toEqual({
    before: { transform: 'translate(12px, 330px)', bottom: 194, shown: false },
    scroll: 143,
    after: { transform: 'translate(12px, 330px)', bottom: 194, shown: true },
    fieldTop: 202,
  });
});
