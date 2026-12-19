import type { ChartSpec } from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { rates, ratesTable } from '../test/fixtures/phase-3-projects';
import { embedSlug } from './embed-folder';
import {
  DEFAULT_IMAGE_OPTIONS,
  fileName,
  imageFileName,
  imageSize,
  imageSpec,
  imageTitle,
  largestScale,
  MAX_CANVAS_AREA,
  SIZE_PRESETS,
} from './export-options';
import { newProject } from './project';

it('lists the agreed presets and keeps chart size free of size overrides', () => {
  expect(SIZE_PRESETS).toEqual([
    { id: 'chart', label: 'Chart size' },
    { id: 'phone', label: 'Phone', width: 320 },
    { id: 'tablet', label: 'Tablet', width: 768 },
    { id: 'desktop', label: 'Desktop', width: 1280 },
    { id: 'social', label: 'Social card', width: 1200, height: 630 },
    { id: 'square', label: 'Square', width: 1080, height: 1080 },
  ]);
  expect(DEFAULT_IMAGE_OPTIONS).toEqual({
    format: 'png',
    size: { preset: 'chart' },
    scale: 2,
    background: 'theme',
    chartOnly: false,
  });
  expect(imageSpec(rates, DEFAULT_IMAGE_OPTIONS)).toEqual(rates);
});

it('removes editorial chrome and title sugar while keeping all other chart content', () => {
  const spec: ChartSpec = {
    ...rates,
    title: { text: 'Sugar', subtitle: 'Sugar subtitle' },
    subtitle: 'Subtitle',
    chrome: {
      eyebrow: 'Eyebrow',
      title: 'Title',
      subtitle: 'Subtitle',
      source: 'Source',
      byline: 'Byline',
      footer: 'Footer',
      brand: 'Brand',
    },
    annotations: [{ type: 'text', text: 'Keep this note', x: '2023-01-01', y: 0.2 }],
  };
  const original = structuredClone(spec);
  const { title, subtitle, ...rest } = spec;
  expect(imageSpec(spec, { ...DEFAULT_IMAGE_OPTIONS, chartOnly: true })).toEqual({
    ...rest,
    chrome: { brand: 'Brand' },
  });
  expect(spec).toEqual(original);
});

it.each([
  { preset: 'social', width: 1200, height: 630 },
  { preset: 'square', width: 1080, height: 1080 },
] as const)(
  'keeps the complete $preset figure within its fixed dimensions',
  ({ preset, width, height }) => {
    expect(imageSpec(rates, { ...DEFAULT_IMAGE_OPTIONS, size: { preset } })).toEqual({
      ...rates,
      width,
      height,
      chromeLayout: 'subtract',
    });
  },
);

it.each([
  { size: { preset: 'phone' }, width: 320 },
  { size: { preset: 'tablet' }, width: 768 },
  { size: { preset: 'desktop' }, width: 1280 },
  { size: { preset: 'custom', width: 875 }, width: 875 },
] as const)('keeps the saved height at width $width', ({ size, width }) => {
  expect(
    imageSpec(
      { ...rates, height: 900, chromeLayout: 'grow' },
      {
        ...DEFAULT_IMAGE_OPTIONS,
        size,
      },
    ),
  ).toEqual({ ...rates, width, height: 900, chromeLayout: 'grow', responsive: true });
});

it('lets table rows determine height even for a fixed preset', () => {
  const spec = imageSpec(ratesTable, { ...DEFAULT_IMAGE_OPTIONS, size: { preset: 'social' } });
  expect(validateSpec(structuredClone(spec)).errors).toEqual([]);
  expect(spec).toEqual(ratesTable);
});

it('changes only the theme background for transparent output', () => {
  const spec: ChartSpec = {
    ...rates,
    theme: {
      colors: { background: '#fff', text: '#222' },
      fonts: { family: 'Inter' },
    },
  };
  const original = structuredClone(spec);
  expect(imageSpec(spec, { ...DEFAULT_IMAGE_OPTIONS, background: 'transparent' })).toEqual({
    ...spec,
    theme: { ...spec.theme, colors: { ...spec.theme?.colors, background: 'transparent' } },
  });
  expect(spec).toEqual(original);
});

it.each([
  ['Revenue: 2025 / 2026!', 'revenue-2025-2026.png'],
  ['東京の売上', '東京の売上.png'],
  ['जनसंख्या 2025', 'जनसंख्या-2025.png'],
  ['سُكَّان 2025', 'سُكَّان-2025.png'],
  ['', 'chart.png'],
  ['../\\...?!', 'chart.png'],
  ['.Hidden / path\\name', 'hidden-path-name.png'],
])('makes a safe download name for %j', (title, expected) => {
  expect(fileName(title, 'png')).toBe(expected);
});

it('sanitizes the extension as well as the stem', () => {
  expect(fileName('Title', '../png\\')).toBe('title.png');
});

it('caps scale at the canvas area limit and refuses even 1x past it', () => {
  expect(MAX_CANVAS_AREA).toBe(16_777_216);
  expect([
    largestScale(4096 / 3, 4096 / 3),
    largestScale(2048, 2048),
    largestScale(2049, 2048),
    largestScale(4096, 4096),
    largestScale(4097, 4096),
  ]).toEqual([3, 2, 1, 1, 0]);
});

it('refuses invalid measured dimensions', () => {
  expect([
    largestScale(0, 10),
    largestScale(-1, 10),
    largestScale(Infinity, 10),
    largestScale(10, NaN),
  ]).toEqual([0, 0, 0, 0]);
});

it('resolves each requested image size without leaking preset metadata', () => {
  expect([
    ...SIZE_PRESETS.map(({ id }) => imageSize({ ...DEFAULT_IMAGE_OPTIONS, size: { preset: id } })),
    imageSize({ ...DEFAULT_IMAGE_OPTIONS, size: { preset: 'custom', width: 875.5 } }),
  ]).toEqual([
    {},
    { width: 320 },
    { width: 768 },
    { width: 1280 },
    { width: 1200, height: 630 },
    { width: 1080, height: 1080 },
    { width: 876 },
  ]);
});

it('uses authored string, object and empty titles consistently for image and data names', () => {
  const projects = ['Revenue: 2026!', { text: '東京の売上' }, ''].map((title) =>
    newProject({ ...rates, chrome: { title } }),
  );
  expect(
    projects.map((project) => ({
      title: imageTitle(project),
      png: imageFileName(project, 'png'),
      csv: imageFileName(project, 'csv'),
      slug: embedSlug(project),
    })),
  ).toEqual([
    {
      title: 'Revenue: 2026!',
      png: 'revenue-2026.png',
      csv: 'revenue-2026.csv',
      slug: 'revenue-2026',
    },
    { title: '東京の売上', png: '東京の売上.png', csv: '東京の売上.csv', slug: '東京の売上' },
    { title: '', png: 'chart.png', csv: 'chart.csv', slug: 'chart' },
  ]);
});

it('uses the top-level chart title for every export when chrome has no title', () => {
  const project = newProject({ ...rates, title: { text: 'Top level title' }, chrome: {} });
  expect([imageTitle(project), imageFileName(project, 'png'), embedSlug(project)]).toEqual([
    'Top level title',
    'top-level-title.png',
    'top-level-title',
  ]);
});

it('keeps shorthand palette colors in a transparent image or embed', () => {
  const colors = ['#123456', '#abcdef'];
  const spec = { ...rates, theme: { colors } };
  const transparent = imageSpec(spec, { ...DEFAULT_IMAGE_OPTIONS, background: 'transparent' });
  expect(validateSpec(structuredClone(transparent)).errors).toEqual([]);
  expect(transparent).toEqual({
    ...rates,
    theme: { colors: { categorical: colors, background: 'transparent' } },
  });
});
