import {
  adaptTheme,
  broadsheet,
  checkPaletteDistinguishability,
  clarity,
  contrastRatio,
  resolveTheme,
  type TokenValue,
  wire,
} from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { newProject } from '../project';
import { BUILT_IN_THEMES, builtInTheme, CLARITY_SNAPSHOT } from './built-in';
import { themeIsCurrent } from './chart-theme';
import { parseTheme } from './parse';
import { BUILT_IN_IDS } from './types';

function requiredTheme(id: string) {
  const theme = builtInTheme(id);
  if (!theme) throw new Error(`Missing built-in ${id}`);
  return theme;
}

function appearance(theme: ReturnType<typeof resolveTheme>) {
  const { _authored: _a, _tokenPairs: _p, ...rendered } = theme;
  return rendered;
}

function token(value: TokenValue | undefined, mode: 'light' | 'dark'): string {
  if (!value) throw new Error('Missing color');
  return typeof value === 'string' ? value : value[mode];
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

  it('pins every editor-exposed key for every built-in', () => {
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
          'fontSize',
          'fontWeight',
          'lineHeight',
        ]);
    }
  });

  it('freezes the deprecated Clarity preset at OpenChart 9.6.1', () => {
    expect(CLARITY_SNAPSHOT).toEqual(clarity);
    expect(Object.isFrozen(CLARITY_SNAPSHOT)).toBe(true);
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
      const original = resolveTheme({ ...preset, fonts: { ...preset.fonts, family } });
      const pinned = resolveTheme(requiredTheme(id).config);
      expect(appearance(pinned), id).toEqual(appearance(original));
      expect(appearance(adaptTheme(pinned)), id).toEqual(appearance(adaptTheme(original)));
    }
  });

  it('gives High contrast 7:1 ink and distinguishable categorical neighbors in both schemes', () => {
    const colors = requiredTheme('high-contrast').config.colors;
    if (!colors || Array.isArray(colors)) throw new Error('Missing color object');
    for (const mode of ['light', 'dark'] as const) {
      for (const key of ['text', 'axis', 'gridline'] as const)
        expect(
          contrastRatio(token(colors[key], mode), token(colors.background, mode)),
          `${mode} ${key}`,
        ).toBeGreaterThanOrEqual(7);
      for (const palette of [colors.categorical, colors.categoricalFill]) {
        if (!palette || palette.length < 2) throw new Error('Missing palette');
        for (let index = 1; index < palette.length; index++)
          expect(
            checkPaletteDistinguishability(
              [token(palette[index - 1], mode), token(palette[index], mode)],
              'deuteranopia',
            ),
          ).toBe(true);
      }
    }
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
