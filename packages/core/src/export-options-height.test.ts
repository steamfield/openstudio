import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, test } from 'vitest';
import { revenueSpec } from '../samples/patterns';
import { choroplethProject } from '../test/fixtures/map-geographies';
import { DEFAULT_IMAGE_OPTIONS, imageSpec } from './export-options';

const chart: ChartSpec = { ...revenueSpec, height: 600, chromeLayout: 'subtract' };
const map = { ...choroplethProject().spec, height: 600, chromeLayout: 'subtract' as const };

test('width presets retain the full saved chart and map settings and default chart responsiveness', () => {
  for (const [size, width] of [
    [{ preset: 'phone' }, 320],
    [{ preset: 'tablet' }, 768],
    [{ preset: 'desktop' }, 1280],
    [{ preset: 'custom', width: 875.5 }, 876],
  ] as const) {
    for (const responsive of [undefined, false, { preserveEnd: false }] as const) {
      const spec = { ...chart, responsive };
      const before = structuredClone(spec);
      expect(imageSpec(spec, { ...DEFAULT_IMAGE_OPTIONS, size })).toEqual({
        ...spec,
        width,
        responsive: responsive ?? true,
      });
      expect(spec).toEqual(before);
    }
    expect(imageSpec(map, { ...DEFAULT_IMAGE_OPTIONS, size })).toEqual({ ...map, width });
  }
});

test('fixed presets override saved sizes while Chart size retains the saved spec', () => {
  for (const spec of [chart, map]) {
    expect(imageSpec(spec, DEFAULT_IMAGE_OPTIONS)).toEqual(spec);
    for (const [preset, width, height] of [
      ['social', 1200, 630],
      ['square', 1080, 1080],
    ] as const)
      expect(imageSpec(spec, { ...DEFAULT_IMAGE_OPTIONS, size: { preset } })).toEqual({
        ...spec,
        width,
        height,
        chromeLayout: 'subtract',
      });
  }
});

test('Auto height width exports remain byte identical and retain authored responsive settings', () => {
  const { height: _height, chromeLayout: _layout, ...auto } = chart;
  for (const responsive of [undefined, false, { preserveEnd: false }] as const) {
    const spec = { ...auto, chromeLayout: 'grow' as const, responsive };
    expect(
      JSON.stringify(imageSpec(spec, { ...DEFAULT_IMAGE_OPTIONS, size: { preset: 'phone' } })),
    ).toBe(JSON.stringify({ ...auto, responsive, width: 320 }));
  }
  const { height: _mapHeight, ...autoMap } = map;
  expect(
    JSON.stringify(imageSpec(autoMap, { ...DEFAULT_IMAGE_OPTIONS, size: { preset: 'phone' } })),
  ).toBe(JSON.stringify({ ...autoMap, width: 320 }));
});
