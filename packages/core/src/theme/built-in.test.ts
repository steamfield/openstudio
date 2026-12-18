import {
  adaptTheme,
  broadsheet,
  checkPaletteDistinguishability,
  clarity,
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

  it('pins the same full config key-path set for all built-ins, plus the Clarity headline face', () => {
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
        id === 'clarity' ? [...paths, 'chrome.title.fontFamily'].sort() : paths,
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
          ...(theme.id === 'clarity' && key === 'title' ? ['fontFamily'] : []),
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

  it('freezes the deprecated Clarity preset at OpenChart 9.6.1', () => {
    expect(CLARITY_SNAPSHOT).toEqual(clarity);
    expect(Object.isFrozen(CLARITY_SNAPSHOT)).toBe(true);
    expect(Object.isFrozen(CLARITY_SNAPSHOT.colors)).toBe(true);
    expect(Object.isFrozen(CLARITY_SNAPSHOT.chrome?.eyebrow)).toBe(true);
  });

  it('expands Clarity without changing its light or dark drawing or reporting legacy charts as updated', () => {
    const legacy = resolveTheme(CLARITY_SNAPSHOT);
    const expanded = resolveTheme(requiredTheme('clarity').config);
    expect(appearance(expanded)).toEqual(appearance(legacy));
    expect(appearance(adaptTheme(expanded))).toEqual(appearance(adaptTheme(legacy)));
    expect(
      themeIsCurrent(
        newProject({ ...revenueSpec, theme: CLARITY_SNAPSHOT }),
        requiredTheme('clarity'),
      ),
    ).toBe(true);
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

  it('keeps the original Broadsheet and Wire drawing with the bundled font substitutions', () => {
    for (const [id, preset, family] of [
      ['broadsheet', broadsheet, '"Source Serif 4", Georgia, serif'],
      ['wire', wire, requiredTheme('clarity').config.fonts?.family],
    ] as const) {
      const original = resolveTheme({
        ...preset,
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

  it('gives resolved High contrast ink 7:1, every series 3:1 and distinguishes all pairs', () => {
    // OpenChart's default ΔE (CIE76, 15). High contrast's nearest pair under deuteranopia is ~25.8.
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
          expect(contrastRatio(color, theme.colors.background)).toBeGreaterThanOrEqual(3);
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
