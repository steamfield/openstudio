import { expect, it } from 'vitest';
import { chartProject } from '../test/generate/charts';
import { ProjectFormatError } from './errors';
import { socialFrame } from './social-frame';
import { customSocialTarget, SOCIAL_TARGETS, type SocialTarget } from './social-sizes';

const line = chartProject('line', { title: 'Amazon pulls away', source: 'Annual reports' }).spec;
const byId = (id: string) => SOCIAL_TARGETS.find((target) => target.id === `builtin:${id}`)!;
const custom = (width: number, height: number) =>
  customSocialTarget('custom:00000000-0000-4000-8000-000000000001', 'Odd', width, height);

it.each([
  ['instagram-portrait', 432, 540, 2.5, 0, 0],
  ['instagram-square', 432, 432, 2.5, 0, 0],
  ['instagram-story', 432, 540, 2.5, 0, 285],
  ['reddit-landscape', 480, 360, 3, 0, 0],
  ['tiktok-vertical', 432, 534, 1.5, 0, 192],
])(
  'frames %s at its measured layout, density and offset',
  (id, width, height, density, left, top) => {
    const frame = socialFrame(line, byId(id));
    expect({ ...frame, spec: undefined }).toEqual({
      spec: undefined,
      width,
      height,
      density,
      left,
      top,
    });
    expect(frame.spec).toMatchObject({ width, height, chromeLayout: 'subtract' });
  },
);

it('lays LinkedIn out at a fractional height that still fills all 628 pixel rows', () => {
  const frame = socialFrame(line, byId('linkedin-landscape'));
  expect(frame.width).toBe(800);
  expect(frame.height).toBeCloseTo(418 + 2 / 3, 12);
  expect(Math.trunc(frame.height * frame.density)).toBe(628);
  expect(frame.spec).toMatchObject({ width: 800, height: frame.height });
});

it('fills every pixel of odd custom sizes across the whole allowed range', () => {
  const short: [number, number, number, number][] = [];
  for (let width = 320; width <= 2400; width += 7)
    for (const height of [320, 321, 384, 389, 999, 1333, 2399, 2400]) {
      const frame = socialFrame(line, custom(width, height));
      const pixels: [number, number] = [
        Math.trunc(frame.width * frame.density),
        Math.trunc(frame.height * frame.density),
      ];
      if (pixels[0] !== width || pixels[1] !== height) short.push([width, height, ...pixels]);
      expect([frame.left, frame.top]).toEqual([0, 0]);
    }
  expect(short).toEqual([]);
});

it('raises tick, small, endpoint and title type on wide recipes and keeps larger authored sizes', () => {
  expect(socialFrame(line, byId('linkedin-landscape')).spec.theme?.fonts?.sizes).toEqual({
    axisTick: 21,
    small: 17,
    endpointLabel: 18,
    title: 34,
  });
  expect(socialFrame(line, byId('reddit-landscape')).spec.theme?.fonts?.sizes).toEqual({
    axisTick: 13,
  });
  const authored = {
    ...line,
    theme: { ...line.theme, fonts: { family: 'Lora', sizes: { axisTick: 30, title: 40 } } },
  };
  expect(socialFrame(authored, byId('linkedin-landscape')).spec.theme?.fonts).toEqual({
    family: 'Lora',
    sizes: { axisTick: 30, title: 40, small: 17, endpointLabel: 18 },
  });
});

it('keeps the theme type of the narrow recipes', () => {
  for (const id of ['instagram-portrait', 'instagram-square', 'instagram-story', 'tiktok-vertical'])
    expect(socialFrame(line, byId(id)).spec.theme).toEqual(line.theme);
});

it('leaves the source spec untouched', () => {
  const before = structuredClone(line);
  socialFrame(line, byId('linkedin-landscape'));
  expect(line).toEqual(before);
});

it('frames a map at the same fixed size', () => {
  const map = chartProject('choropleth', { title: 'Rates by state' }).spec;
  const frame = socialFrame(map, byId('instagram-square'));
  expect(frame.spec).toMatchObject({
    type: 'map',
    width: 432,
    height: 432,
    chromeLayout: 'subtract',
  });
});

it('refuses a table', () => {
  const table = chartProject('table').spec;
  expect(() => socialFrame(table, byId('instagram-square'))).toThrow(
    new ProjectFormatError('Social sizes are for charts and maps only.'),
  );
});

it.each<[string, SocialTarget]>([
  ['an altered built-in', { ...SOCIAL_TARGETS[0], height: 1200 }],
  ['an unknown recipe', { ...custom(600, 600), recipe: 'custom-v9' }],
])('refuses %s', (_, target) => {
  expect(() => socialFrame(line, target)).toThrow(ProjectFormatError);
});
