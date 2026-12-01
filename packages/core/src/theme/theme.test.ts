import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { newProject } from '../project';
import { CLARITY_SNAPSHOT } from './built-in';
import { chartTheme, themeIsCurrent, withTheme } from './chart-theme';
import { parseTheme, ThemeFormatError } from './parse';
import type { StudioTheme } from './types';

const herald: StudioTheme = {
  format: 'openstudio-theme',
  version: 1,
  id: 'herald',
  name: 'Herald',
  config: { colors: { categorical: ['#123456', '#abcdef'] } },
  fonts: [
    {
      family: 'Herald Serif',
      weight: '100 900',
      style: 'normal',
      assetId: 'serif',
      data: 'd09GMg==',
    },
    { family: 'Herald_Sans-2', weight: '400', style: 'italic', assetId: 'sans' },
  ],
  footer: { attribution: false },
};

describe('theme bodies and files', () => {
  it('reads two fonts and preserves embedded font data through JSON', () => {
    expect(parseTheme(JSON.parse(JSON.stringify(herald)))).toEqual(herald);
  });

  it('accepts four fonts with a family at the 64-character limit', () => {
    const theme = {
      ...herald,
      fonts: Array.from({ length: 4 }, () => ({ ...herald.fonts[0], family: 'A'.repeat(64) })),
    };
    expect(parseTheme(theme)).toEqual(theme);
  });

  it.each([
    ['format', { format: 'chart' }, 'must be "openstudio-theme"'],
    ['version', { version: 2 }, 'must be 1'],
    ['name', { name: undefined }, 'must be nonempty text'],
    ['name', { name: '' }, 'must be nonempty text'],
    ['id', { id: 'Herald!' }, 'may use only lowercase letters, digits and hyphens'],
    ['id', { id: '' }, 'may use only lowercase letters, digits and hyphens'],
    [
      'fonts.0.family',
      { fonts: [{ ...herald.fonts[0], family: 'Herald;}' }] },
      'may use only letters, digits, spaces, hyphens and underscores, up to 64 characters',
    ],
    [
      'fonts.0.family',
      { fonts: [{ ...herald.fonts[0], family: 'a'.repeat(65) }] },
      'may use only letters, digits, spaces, hyphens and underscores, up to 64 characters',
    ],
    [
      'fonts.0.weight',
      { fonts: [{ ...herald.fonts[0], weight: 'bold' }] },
      'must be a number string or a range such as "100 900"',
    ],
    [
      'fonts.0.style',
      { fonts: [{ ...herald.fonts[0], style: 'oblique' }] },
      'must be "normal" or "italic"',
    ],
    [
      'fonts',
      { fonts: Array.from({ length: 5 }, () => herald.fonts[0]) },
      'must be a list of at most four fonts',
    ],
    ['fonts', { fonts: {} }, 'must be a list of at most four fonts'],
    ['fonts.0', { fonts: [null] }, 'must be an object'],
    ['fonts.0.assetId', { fonts: [{ ...herald.fonts[0], assetId: 2 }] }, 'must be text'],
    ['fonts.0.data', { fonts: [{ ...herald.fonts[0], data: 2 }] }, 'must be text'],
    ['footer.attribution', { footer: {} }, 'must be true or false'],
    ['footer.attribution', { footer: { attribution: 'yes' } }, 'must be true or false'],
    ['footer', { footer: null }, 'must be an object'],
    ['config', { config: [] }, 'must be an object'],
    ['config', { config: null }, 'must be an object'],
  ])('refuses invalid %s (%j)', (path, fields, problem) => {
    const read = () => parseTheme({ ...herald, ...fields });
    expect(read).toThrow(ThemeFormatError);
    expect(read).toThrow(`The theme's "${path}" field ${problem}.`);
  });

  it('names the body when the theme is not an object', () => {
    expect(() => parseTheme(null)).toThrow(
      new ThemeFormatError('The theme\'s "theme" field must be an object.'),
    );
  });
});

describe('a chart’s theme', () => {
  it('derives Clarity only for its exact snapshot, regardless of object key order', () => {
    const project = newProject({
      ...revenueSpec,
      theme: {
        ...CLARITY_SNAPSHOT,
        colors: {
          axis: { light: '#52525b', dark: '#a1a1aa' },
          background: { light: '#ffffff', dark: '#09090b' },
        },
      },
    });
    expect(chartTheme(project)).toEqual({ ref: { id: 'clarity', name: 'Clarity' } });
    expect(chartTheme(newProject({ ...revenueSpec, theme: herald.config }))).toEqual({});
    const explicit = { ...project, theme: { ref: { id: 'missing', name: 'Lost' } } };
    expect(chartTheme(explicit)).toEqual(explicit.theme);
  });

  it('compares config by content, ignoring the theme name and object key order', () => {
    const config = { fonts: { family: 'Herald' }, ...herald.config };
    const theme = { ...herald, config };
    const project = withTheme(newProject(revenueSpec), theme);
    expect(
      themeIsCurrent(project, {
        ...theme,
        name: 'Renamed',
        config: { ...herald.config, fonts: { family: 'Herald' } },
      }),
    ).toBe(true);
    expect(
      themeIsCurrent(project, {
        ...theme,
        config: { ...config, colors: { categorical: ['#654321', '#abcdef'] } },
      }),
    ).toBe(false);
  });

  it('detects a dark-only color edit to a theme', () => {
    const theme = {
      ...herald,
      config: { colors: { text: { light: '#111111', dark: '#eeeeee' } } },
    };
    const project = withTheme(newProject(revenueSpec), theme);
    expect(
      themeIsCurrent(project, {
        ...theme,
        config: { colors: { text: { light: '#111111', dark: '#dddddd' } } },
      }),
    ).toBe(false);
  });

  it.each([
    true,
    false,
  ])('replaces the whole snapshot and attribution (%s), retaining dark mode and Refine colors', (attribution) => {
    const spec = {
      ...revenueSpec,
      watermark: !attribution,
      theme: { borderRadius: 20 },
      mark: 'line' as const,
      encoding: {
        x: { field: 'year', type: 'temporal' as const },
        y: { field: 'revenue', type: 'quantitative' as const },
        color: {
          field: 'company',
          type: 'nominal' as const,
          scale: { range: ['#111111', '#eeeeee'] },
        },
      },
    };
    const project = { ...newProject(spec), theme: { darkMode: 'force', future: { kept: true } } };
    const before = structuredClone(project);
    expect(withTheme(project, { ...herald, footer: { attribution } })).toEqual({
      ...project,
      spec: { ...project.spec, theme: herald.config, watermark: attribution },
      theme: { ...project.theme, ref: { id: 'herald', name: 'Herald' } },
    });
    expect(project).toEqual(before);
  });
});
