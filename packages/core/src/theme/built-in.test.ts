import {
  adaptTheme,
  broadsheet,
  checkPaletteDistinguishability,
  contrastRatio,
  resolveTheme,
  wire,
} from '@opendata-ai/openchart-core';
import { compileChart, diagnoseChart, validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { requiredTheme } from '../../test/fixtures/built-in-theme';
import { newProject } from '../project';
import { BUILT_IN_THEMES, builtInTheme, CLARITY_SNAPSHOT } from './built-in';
import { themeIsCurrent } from './chart-theme';
import { parseTheme } from './parse';
import { BUILT_IN_IDS } from './types';

function appearance(theme: ReturnType<typeof resolveTheme>) {
  const { colors, fonts, spacing, chrome, rule, borderRadius, isDark, seriesStrategy } = theme;
  return { colors, fonts, spacing, chrome, rule, borderRadius, isDark, seriesStrategy };
}

function keyPaths(value: unknown, prefix = ''): string[] {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    prefix === 'rule' ||
    ('light' in value && 'dark' in value)
  )
    return [prefix];
  return Object.entries(value)
    .flatMap(([key, child]) => keyPaths(child, prefix ? `${prefix}.${key}` : key))
    .sort();
}

describe('built-in chart themes', () => {
  it('lists the contracted ids in order and returns no theme for an unknown id', () => {
    expect(BUILT_IN_THEMES.map((theme) => theme.id)).toEqual(BUILT_IN_IDS);
    expect(builtInTheme('missing')).toBeUndefined();
  });

  it.each(BUILT_IN_IDS)('reads and validates %s on the revenue chart', (id) => {
    const theme = requiredTheme(id);
    expect(parseTheme(theme)).toEqual(theme);
    expect(validateSpec({ ...revenueSpec, theme: theme.config }).errors).toEqual([]);
    expect(theme.footer).toEqual({ attribution: true });
  });

  it('pins the full config keys including explicit headline faces', () => {
    const headline = new Set([
      'clarity',
      'studio-record',
      'studio-weekly',
      'studio-atlas',
      'studio-ledger',
      'studio-bulletin',
    ]);
    const paths = keyPaths(requiredTheme('broadsheet').config);
    expect(paths).toEqual(
      expect.arrayContaining([
        'colors.hairline',
        'colors.annotationFill',
        'colors.annotationText',
        'rule',
        'borderRadius',
        'chrome.subtitle.color',
        'chrome.byline.color',
        'chrome.footer.color',
      ]),
    );
    for (const id of BUILT_IN_IDS)
      expect(keyPaths(requiredTheme(id).config), id).toEqual(
        headline.has(id) ? [...paths, 'chrome.title.fontFamily'].sort() : paths,
      );
    for (const theme of BUILT_IN_IDS.map(requiredTheme)) {
      const colors = theme.config.colors;
      expect(colors, theme.id).not.toBeInstanceOf(Array);
      if (!colors || Array.isArray(colors)) throw new Error('Missing color object');
      expect(
        Object.keys(colors)
          .filter((key) =>
            [
              'categorical',
              'categoricalFill',
              'sequential',
              'diverging',
              'background',
              'text',
              'gridline',
              'axis',
              'muted',
            ].includes(key),
          )
          .sort(),
        theme.id,
      ).toEqual([
        'axis',
        'background',
        'categorical',
        'categoricalFill',
        'diverging',
        'gridline',
        'muted',
        'sequential',
        'text',
      ]);
      expect(Object.keys(colors.sequential ?? {}).sort(), theme.id).toEqual([
        'blue',
        'green',
        'orange',
        'purple',
        'teal',
      ]);
      expect(Object.keys(colors.diverging ?? {}).sort(), theme.id).toEqual([
        'brownTeal',
        'redBlue',
      ]);
      expect(Object.keys(theme.config.fonts ?? {}).sort(), theme.id).toEqual([
        'family',
        'mono',
        'sizes',
        'weights',
      ]);
      expect(Object.keys(theme.config.fonts?.sizes ?? {}).sort(), theme.id).toEqual([
        'axisTick',
        'body',
        'endpointLabel',
        'endpointValue',
        'metricLabel',
        'metricValue',
        'small',
        'subtitle',
        'title',
      ]);
      expect(Object.keys(theme.config.fonts?.weights ?? {}).sort(), theme.id).toEqual([
        'bold',
        'medium',
        'normal',
        'semibold',
      ]);
      expect(theme.config.spacing?.chromeToChart, theme.id).toBeTypeOf('number');
      expect(theme.config.spacing?.chartToFooter, theme.id).toBeTypeOf('number');
      for (const key of ['title', 'source'] as const)
        expect(Object.keys(theme.config.chrome?.[key] ?? {}).sort(), theme.id).toEqual([
          'color',
          ...(headline.has(theme.id) && key === 'title' ? ['fontFamily'] : []),
          'fontSize',
          'fontWeight',
          'lineHeight',
        ]);
    }
  });

  it('ignores extra internal fields when comparing resolved appearance', () => {
    const resolved = resolveTheme(requiredTheme('clarity').config);
    const before = { ...resolved, _x: 'old' };
    const after = { ...resolved, _x: 'new' };
    expect(appearance(before)).toEqual(appearance(after));
  });

  it('deep-freezes every built-in config', () => {
    for (const { config } of BUILT_IN_THEMES) {
      expect(Object.isFrozen(config)).toBe(true);
      expect(Object.isFrozen(config.colors)).toBe(true);
      expect(Object.isFrozen(config.chrome?.title)).toBe(true);
      expect(Object.isFrozen(config.fonts?.sizes)).toBe(true);
    }
  });

  it('starts with Clarity and uses its full line palette on both backgrounds', () => {
    const first = BUILT_IN_THEMES[0];
    expect(first.id).toBe('clarity');
    expect(Object.isFrozen(CLARITY_SNAPSHOT)).toBe(true);
    expect(Object.isFrozen(CLARITY_SNAPSHOT.colors)).toBe(true);
    expect(Object.isFrozen(CLARITY_SNAPSHOT.chrome?.eyebrow)).toBe(true);
    const starter = resolveTheme(revenueSpec.theme);
    expect(starter.colors.categorical).toEqual([
      '#1f6afc',
      '#960000',
      '#00754d',
      '#a00eb2',
      '#966e00',
      '#26303d',
    ]);
    expect(adaptTheme(starter).colors.categorical).toEqual([
      '#0098ec',
      '#ff6253',
      '#49e6a3',
      '#feacff',
      '#ffea63',
      '#b9c0c6',
    ]);
    const expanded = resolveTheme(first.config);
    expect(appearance(expanded)).toEqual(appearance(starter));
    expect(appearance(adaptTheme(expanded))).toEqual(appearance(adaptTheme(starter)));
    expect(themeIsCurrent(newProject(revenueSpec), first)).toBe(true);
  });

  it('uses the bundled serif for Broadsheet and compact Inter for Wire', () => {
    expect(requiredTheme('broadsheet').config.fonts?.family).toBe(
      '"Source Serif 4", Georgia, serif',
    );
    const wire = resolveTheme(requiredTheme('wire').config);
    const clarity = resolveTheme(requiredTheme('clarity').config);
    expect(wire.fonts.family).toContain('Inter');
    expect(wire.fonts.sizes.body).toBeLessThan(clarity.fonts.sizes.body);
    expect(wire.spacing.chromeToChart).toBeLessThan(clarity.spacing.chromeToChart);
    expect(wire.spacing.chartToFooter).toBeLessThan(clarity.spacing.chartToFooter);
  });

  it('keeps the Broadsheet and Wire layout and ink outside their new series palettes', () => {
    for (const [id, preset, family] of [
      ['broadsheet', broadsheet, '"Source Serif 4", Georgia, serif'],
      ['wire', wire, requiredTheme('clarity').config.fonts?.family],
    ] as const) {
      const { colors } = requiredTheme(id).config;
      if (!colors || Array.isArray(colors)) throw new Error('Missing color object');
      const { categorical, categoricalFill } = colors;
      const original = resolveTheme({
        ...preset,
        colors: { ...preset.colors, categorical, categoricalFill },
        fonts: {
          ...preset.fonts,
          family,
          sizes: { ...preset.fonts?.sizes, ...(id === 'wire' ? { axisTick: 12 } : {}) },
        },
      });
      const pinned = resolveTheme(requiredTheme(id).config);
      expect(appearance(pinned), id).toEqual(appearance(original));
      expect(appearance(adaptTheme(pinned)), id).toEqual(appearance(adaptTheme(original)));
    }
  });

  it('gives each theme a distinct six-color palette that stays legible on both backgrounds', () => {
    const palettes = new Set<string>();
    for (const { id, config } of BUILT_IN_THEMES) {
      const light = resolveTheme(config);
      for (const { colors, isDark } of [light, adaptTheme(light)]) {
        const mode = id + (isDark ? ' dark' : ' light');
        const key = colors.categorical.join(',');
        expect(palettes.has(key), mode).toBe(false);
        palettes.add(key);
        // Strokes also color small endpoint labels. Filled marks only need graphic contrast.
        for (const [palette, minimum] of [
          [colors.categorical, 4.5],
          [colors.categoricalFill, 3],
        ] as const) {
          expect(palette, mode).toHaveLength(6);
          expect(
            palette.filter((color) => contrastRatio(color, colors.background) < minimum),
            mode,
          ).toEqual([]);
          // OpenChart checks every pair in CIE Lab after simulation (CIE76 ΔE ≥ 15).
          for (const vision of ['protanopia', 'deuteranopia', 'tritanopia'] as const)
            expect(
              checkPaletteDistinguishability(palette, vision, id === 'clarity' ? 19 : 15),
              `${mode} ${vision}`,
            ).toBe(true);
        }
      }
    }
  });

  it('gives resolved High contrast ink 7:1, every series 4.5:1 and distinguishes all pairs', () => {
    expect(checkPaletteDistinguishability(['#d62728', '#2ca02c'], 'deuteranopia')).toBe(false);
    const light = resolveTheme(requiredTheme('high-contrast').config);
    for (const theme of [light, adaptTheme(light)]) {
      for (const color of [
        theme.colors.text,
        theme.colors.axis,
        theme.colors.gridline,
        ...Object.values(theme.chrome).map((chrome) => chrome.color),
      ])
        expect(contrastRatio(color, theme.colors.background)).toBeGreaterThanOrEqual(7);
      for (const palette of [theme.colors.categorical, theme.colors.categoricalFill]) {
        for (const color of palette)
          expect(contrastRatio(color, theme.colors.background)).toBeGreaterThanOrEqual(4.5);
        expect(checkPaletteDistinguishability(palette, 'deuteranopia')).toBe(true);
      }
    }
  });

  it('keeps Wire axis labels out of the small-axis Publish check', () => {
    const spec = { ...revenueSpec, theme: requiredTheme('wire').config };
    const layout = compileChart(spec, { width: 640, height: 480 });
    expect(layout.theme.fonts.sizes.axisTick).toBe(12);
    expect(diagnoseChart(spec, layout).filter(({ code }) => code === 'type.small-axis')).toEqual(
      [],
    );
  });

  it('keeps the first High contrast series visible on the dark canvas', () => {
    const light = resolveTheme(requiredTheme('high-contrast').config);
    const dark = adaptTheme(light);
    for (const theme of [light, dark]) {
      for (const palette of [theme.colors.categorical, theme.colors.categoricalFill])
        expect(contrastRatio(palette[0], theme.colors.background)).toBeGreaterThanOrEqual(7);
    }
  });
});
