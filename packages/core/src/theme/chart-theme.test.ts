import { resolveTheme } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { sameJson } from '../document';
import { newProject } from '../project';
import { CLARITY_SNAPSHOT } from './built-in';
import {
  chartTheme,
  folderStartingTheme,
  hasDarkColors,
  RENDERED_THEME_KEYS,
  startedInTheme,
  themeIsCurrent,
  withTheme,
} from './chart-theme';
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
  const png =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQEBAAAABkADEogkG3AAAAAElFTkSuQmCC';
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><text>é</text></svg>';
  const pngBytes = atob(png.slice(png.indexOf(',') + 1));
  const pngAtLimit = `data:image/png;base64,${btoa(pngBytes.padEnd(200 * 1024, '\0'))}`;
  const largeSvg = `<svg xmlns="http://www.w3.org/2000/svg"><text>${'é'.repeat(110 * 1024)}</text></svg>`;

  it.each([
    ['PNG', png],
    ['percent-encoded SVG', `data:image/svg+xml,${encodeURIComponent(svg)}`],
    [
      'base64 SVG',
      `data:image/svg+xml;charset=UTF-8;base64,${btoa(Array.from(new TextEncoder().encode(svg), (byte) => String.fromCharCode(byte)).join(''))}`,
    ],
    ['PNG at the decoded 200 KB limit', pngAtLimit],
  ])('accepts a %s logo and preserves the complete theme', (_kind, src) => {
    const theme = {
      ...herald,
      config: { ...herald.config, logo: { src, height: 24, alt: 'Herald' } },
    };
    expect(parseTheme(JSON.parse(JSON.stringify(theme)))).toEqual(theme);
  });

  it.each([
    ['javascript URL', 'javascript:alert(1)'],
    ['JPEG data URL', 'data:image/jpeg;base64,/9j/'],
    ['201 KB PNG', `data:image/png;base64,${btoa(pngBytes.padEnd(201 * 1024, '\0'))}`],
    ['SVG over 200 KB in UTF-8 bytes', `data:image/svg+xml,${encodeURIComponent(largeSvg)}`],
    ['invalid base64 SVG', 'data:image/svg+xml;base64,%%%'],
    ['invalid percent encoding', 'data:image/svg+xml,%FF'],
    ['non-text source', 123],
    ['missing source', undefined],
    ['PNG without its signature', 'data:image/png;base64,AAAA'],
    ['PNG with an incorrect signature', `data:image/png;base64,${btoa(`X${pngBytes.slice(1)}`)}`],
    [
      'SVG with invalid UTF-8',
      `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg"><text>\xff</text></svg>')}`,
    ],
    ['PNG without IHDR', `data:image/png;base64,${btoa(pngBytes.replace('IHDR', 'JUNK'))}`],
    ['SVG text payload', 'data:image/svg+xml,hello'],
    [
      'SVG namespace only inside an attribute value',
      `data:image/svg+xml,<svg note=" xmlns='http://www.w3.org/2000/svg'"/>`,
    ],
    ['SVG with the wrong namespace', 'data:image/svg+xml,<svg xmlns="urn:wrong"/>'],
    [
      'SVG nested in another root',
      'data:image/svg+xml,<root><svg xmlns="http://www.w3.org/2000/svg"/></root>',
    ],
  ])('refuses a logo with a %s', (_kind, src) => {
    expect(() =>
      parseTheme({ ...herald, config: { logo: { src, height: 24, alt: 'Herald' } } }),
    ).toThrowError(
      new ThemeFormatError(
        'The theme\'s "config.logo.src" field must be a PNG or SVG data URL up to 200 KB.',
      ),
    );
  });

  it.each([8, 96])('accepts logo height %s at the inclusive bounds', (height) => {
    const theme = { ...herald, config: { logo: { src: png, height, alt: 'Herald' } } };
    expect(parseTheme(theme)).toEqual(theme);
  });

  it('accepts an SVG root after an XML declaration and comment', () => {
    const theme = {
      ...herald,
      config: {
        logo: {
          src: `data:image/svg+xml,<?xml version="1.0"?><!-- logo -->${svg}`,
          height: 24,
          alt: 'Herald',
        },
      },
    };
    expect(parseTheme(theme)).toEqual(theme);
  });

  it.each([
    [
      'height below the minimum',
      { height: 7 },
      'config.logo.height',
      'must be a number from 8 to 96',
    ],
    [
      'height above the maximum',
      { height: 97 },
      'config.logo.height',
      'must be a number from 8 to 96',
    ],
    ['zero height', { height: 0 }, 'config.logo.height', 'must be a positive number'],
    [
      'unknown position',
      { position: 'middle' },
      'config.logo.position',
      'must be top-left, top-right, bottom-left or bottom-right',
    ],
    ['missing description', { alt: undefined }, 'config.logo.alt', 'must be nonempty text'],
    ['blank description', { alt: '   ' }, 'config.logo.alt', 'must be nonempty text'],
  ])('refuses a logo with %s', (_kind, fields, path, problem) => {
    expect(() =>
      parseTheme({
        ...herald,
        config: { logo: { src: png, height: 24, alt: 'Herald', ...fields } },
      }),
    ).toThrowError(new ThemeFormatError(`The theme's "${path}" field ${problem}.`));
  });

  it('accepts a cleared inherited logo', () => {
    const theme = { ...herald, config: { ...herald.config, logo: null } };
    expect(parseTheme(theme)).toEqual(theme);
  });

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
      'may use only letters, digits, spaces, hyphens and underscores, up to 64 characters, without leading or trailing spaces',
    ],
    [
      'fonts.0.family',
      { fonts: [{ ...herald.fonts[0], family: 'a'.repeat(65) }] },
      'may use only letters, digits, spaces, hyphens and underscores, up to 64 characters, without leading or trailing spaces',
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

  it.each(['   ', ' Herald'])('refuses a family with outer spaces: %j', (family) => {
    expect(() => parseTheme({ ...herald, fonts: [{ ...herald.fonts[0], family }] })).toThrow(
      new ThemeFormatError(
        'The theme\'s "fonts.0.family" field may use only letters, digits, spaces, hyphens and underscores, up to 64 characters, without leading or trailing spaces.',
      ),
    );
  });

  it.each(['0', '1001', '900 100'])('refuses an out-of-bounds or reversed weight: %s', (weight) => {
    expect(() => parseTheme({ ...herald, fonts: [{ ...herald.fonts[0], weight }] })).toThrow(
      new ThemeFormatError(
        'The theme\'s "fonts.0.weight" field must use numbers from 1 to 1000, with the lower weight first.',
      ),
    );
  });

  it('accepts the inclusive weight bounds and equal range endpoints', () => {
    const theme = {
      ...herald,
      fonts: ['1', '1000', '1 1000', '1000 1000'].map((weight) => ({
        ...herald.fonts[0],
        weight,
      })),
    };
    expect(parseTheme(theme)).toEqual(theme);
  });

  it('validates config with OpenChart and names its field', () => {
    expect(() => parseTheme({ ...herald, config: { chrome: { title: '#ffffff' } } })).toThrow(
      new ThemeFormatError(
        'The theme\'s "config.chrome.title" field was removed in v9. Use a { color } object. Run migrateSpecV8 on older documents before compiling.',
      ),
    );
  });

  it('refuses CSS smuggled into a color or a font stack, naming the field', () => {
    const refusal = (config: Record<string, unknown>) => {
      try {
        parseTheme({ ...herald, config });
      } catch (error) {
        return [error instanceof ThemeFormatError, (error as Error).message];
      }
      return 'parsed';
    };
    expect(refusal({ colors: { background: 'red;background:url(https://x.test/a.png)' } })).toEqual(
      [
        true,
        'The theme\'s "config.colors.background" field "red;background:url(https://x.test/a.png)" is not allowed: colors may not contain CSS declarations or resource references.',
      ],
    );
    expect(refusal({ fonts: { family: 'Inter} body{display:none' } })).toEqual([
      true,
      'The theme\'s "config.fonts.family" field "Inter} body{display:none" is not allowed: font stacks may not contain CSS declarations or resource references.',
    ]);
  });

  it('names the body when the theme is not an object', () => {
    expect(() => parseTheme(null)).toThrow(
      new ThemeFormatError('This is not a theme file: it must be a JSON object.'),
    );
  });
});

describe('a chart’s theme', () => {
  it('derives Clarity only for its exact snapshot, regardless of object key order', () => {
    const project = newProject({
      ...revenueSpec,
      theme: {
        ...CLARITY_SNAPSHOT,
        colors: Object.fromEntries(Object.entries(CLARITY_SNAPSHOT.colors).reverse()),
      },
    });
    expect(chartTheme(project)).toEqual({ ref: { id: 'clarity', name: 'Clarity' } });
    expect(chartTheme(newProject({ ...revenueSpec, theme: herald.config }))).toEqual({});
    const explicit = { ...project, theme: { ref: { id: 'missing', name: 'Lost' } } };
    expect(chartTheme(explicit)).toEqual(explicit.theme);
  });

  it('keeps inferring Clarity after enabling dark mode', () => {
    expect(
      chartTheme({
        ...newProject({ ...revenueSpec, theme: CLARITY_SNAPSHOT }),
        theme: { darkMode: 'force' },
      }),
    ).toEqual({ darkMode: 'force', ref: { id: 'clarity', name: 'Clarity' } });
  });

  it('does not infer Clarity when one snapshot color changes', () => {
    expect(
      chartTheme(
        newProject({
          ...revenueSpec,
          theme: { ...CLARITY_SNAPSHOT, colors: { ...CLARITY_SNAPSHOT.colors, axis: '#000000' } },
        }),
      ),
    ).toEqual({});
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

  it('detects a locale or logo edit to a theme', () => {
    const project = withTheme(newProject(revenueSpec), herald);
    expect(
      themeIsCurrent(project, { ...herald, config: { ...herald.config, locale: 'de-DE' } }),
    ).toBe(false);
    expect(
      themeIsCurrent(project, {
        ...herald,
        config: {
          ...herald.config,
          logo: {
            src: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>',
            height: 16,
          },
        },
      }),
    ).toBe(false);
  });

  it.each([true, false])(
    'replaces the whole snapshot and attribution (%s), retaining dark mode and resetting Refine colors',
    (attribution) => {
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
            highlight: ['Amazon'],
            scale: { domain: ['Amazon', 'Apple'], scheme: 'blue', range: ['#111111', '#eeeeee'] },
          },
        },
      };
      const project = { ...newProject(spec), theme: { darkMode: 'force', future: { kept: true } } };
      const before = structuredClone(project);
      expect(withTheme(project, { ...herald, footer: { attribution } })).toEqual({
        ...project,
        spec: {
          ...project.spec,
          theme: herald.config,
          watermark: attribution,
          encoding: {
            ...spec.encoding,
            color: { ...spec.encoding.color, scale: { domain: ['Amazon', 'Apple'] } },
          },
        },
        theme: { ...project.theme, ref: { id: 'herald', name: 'Herald' } },
      });
      expect(project).toEqual(before);
    },
  );
});

it('compares JSON objects by content and preserves array order', () => {
  expect(sameJson({ a: [{ y: 2, x: 1 }], b: null }, { b: null, a: [{ x: 1, y: 2 }] })).toBe(true);
  expect(sameJson(['first', 'second'], ['second', 'first'])).toBe(false);
});

it('compares every public resolved theme key when checking whether a theme is current', () => {
  expect(
    Object.keys(resolveTheme(undefined))
      .filter((key) => !key.startsWith('_'))
      .sort(),
  ).toEqual([...RENDERED_THEME_KEYS].sort());
});

it.each([
  '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">',
  "<!DOCTYPE svg SYSTEM 'http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd'>",
])('accepts an external SVG prolog and preserves the theme: %s', (doctype) => {
  const src = `data:image/svg+xml,${encodeURIComponent(`<?xml version="1.0"?><!-- logo -->${doctype}<svg xmlns="http://www.w3.org/2000/svg"/>`)}`;
  const theme = { ...herald, config: { logo: { src, height: 24, alt: 'Herald' } } };
  expect(parseTheme(theme)).toEqual(theme);
});

it('refuses an SVG internal DTD subset', () => {
  const src = `data:image/svg+xml,${encodeURIComponent('<!DOCTYPE svg [<!ENTITY label "Herald">]><svg xmlns="http://www.w3.org/2000/svg"/>')}`;
  expect(() =>
    parseTheme({ ...herald, config: { logo: { src, height: 24, alt: 'Herald' } } }),
  ).toThrowError(
    new ThemeFormatError(
      'The theme\'s "config.logo.src" field must be a PNG or SVG data URL up to 200 KB.',
    ),
  );
});

it('uses default series colors for an old empty palette without editing the stored object', () => {
  const config = { colors: { background: '#fff' } };
  const value = { ...herald, config: { colors: { ...config.colors, categorical: [] } } };
  expect(parseTheme(value)).toEqual({ ...herald, config });
  expect(value.config.colors).toEqual({ background: '#fff', categorical: [] });
});

describe('a theme with a brand line', () => {
  const branded = { ...herald, footer: { attribution: true, brand: 'herald.example' } };

  it('is accepted, and refused when the line is blank, too long or not text', () => {
    expect(parseTheme(branded)).toEqual(branded);
    for (const brand of [' ', 'x'.repeat(81), 7])
      expect(() => parseTheme({ ...branded, footer: { attribution: true, brand } })).toThrow(
        'The theme\'s "footer.brand" field must be text of 1 to 80 characters.',
      );
  });

  it('draws its line on the chart, and the next theme without one takes it away', () => {
    const chart = newProject(revenueSpec);
    const inBranded = withTheme(chart, branded);
    expect(inBranded.spec.chrome).toEqual({ ...revenueSpec.chrome, brand: 'herald.example' });
    expect(withTheme(inBranded, herald)).toEqual(withTheme(chart, herald));
  });

  it('leaves no empty chrome behind when the line was all there was', () => {
    const { chrome: _chrome, ...bare } = revenueSpec;
    const back = withTheme(withTheme(newProject(bare), branded), herald);
    expect('chrome' in back.spec).toBe(false);
  });

  it('makes a chart out of date when the line changes, and leaves a line of its own alone', () => {
    const chart = withTheme(newProject(revenueSpec), branded);
    expect(themeIsCurrent(chart, branded)).toBe(true);
    expect(themeIsCurrent(chart, { ...branded, footer: { attribution: true, brand: 'x' } })).toBe(
      false,
    );
    expect(themeIsCurrent(withTheme(newProject(revenueSpec), herald), branded)).toBe(false);
    expect(themeIsCurrent(chart, herald)).toBe(true);
  });
});

describe('starting a chart in a theme', () => {
  it('takes the dark mode a new chart starts at, and stays light without one', () => {
    const chart = newProject(revenueSpec);
    expect(startedInTheme(chart, { ...herald, darkMode: 'auto' })).toEqual({
      ...withTheme(chart, herald),
      theme: { ref: { id: 'herald', name: 'Herald' }, darkMode: 'auto' },
    });
    expect(startedInTheme(chart, herald)).toEqual(withTheme(chart, herald));
  });

  it("ignores a dark mode written in the folder's theme file", () => {
    const { id, name, config, footer } = herald;
    expect(folderStartingTheme({ ...herald, ...{ darkMode: 'force' } })).toEqual({
      id,
      name,
      config,
      footer,
    });
  });

  it.each([
    ['a color pair', { colors: { text: { light: '#000', dark: '#fff' } } }, true],
    ['a palette of pairs', { colors: { categorical: [{ light: '#111', dark: '#eee' }] } }, true],
    [
      'a chrome color pair',
      { chrome: { title: { color: { light: '#000', dark: '#fff' } } } },
      true,
    ],
    ['a rule color pair', { rule: { color: { light: '#000', dark: '#fff' } } }, true],
    ['light colors only', { colors: { text: '#000', categorical: ['#111'] } }, false],
    ['no colors', { fonts: { family: 'Inter' } }, false],
  ])('reads whether a theme has dark colors: %s', (_case, config, expected) => {
    expect(hasDarkColors(config)).toBe(expected);
  });
});
