/** Checks source styles against the editor design rules. */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The checkable items of DESIGN.md's "Do not" list, run over every source file
 * in the app, core and library. Tests (`*.test.ts` and `*.test.tsx`), their `*.test-support.ts(x)` files and test/fixtures and the fixture generator in test/generate are not scanned:
 * they hold fixture data and the patterns these rules look for. The `data-legacy` and `studio.css`
 * rules have no allowlist: the prototype editor is gone, and nothing may bring
 * its markup or stylesheet back.
 */

const root = join(import.meta.dirname, '../../../..');
const folders = [
  'apps/web/src',
  'packages/core/src',
  'packages/core/samples',
  'packages/core/test',
  'packages/library/src',
  'packages/library/test',
];
const unscannedFolders = [
  'apps/web/src/test/fixtures',
  'packages/core/test/fixtures',
  'packages/core/test/generate',
];

interface Rule {
  name: string;
  pattern: RegExp;
  /** Limit the rule to files with these extensions. */
  extensions?: string[];
  /** Files, relative to the repo root, where the pattern is allowed. */
  allow?: string[];
}

const rules: Rule[] = [
  {
    name: 'a hex value outside the tokens',
    // A `#` right after a word character or slash is an issue reference (owner/repo#152), not a color.
    pattern: /(?<![\w/])#[0-9a-fA-F]{3,8}\b/,
    // tokens.css is where the values live. patterns.ts holds the starter charts'
    // series colors, which are chart data, not chrome. A color field holds and
    // normalizes chart colors, and its specimen shows one.
    allow: [
      'apps/web/src/styles/tokens.css',
      'packages/core/samples/patterns.ts',
      // Built-in chart themes pin palette and typography colors, independent of editor chrome.
      'packages/core/src/theme/built-in.ts',
      // The assistant's color tool specs give chart colors as example inputs.
      'packages/core/src/assistant/tool-specs/colors.ts',
      'packages/core/src/assistant/tool-specs/annotation.ts',
      'apps/web/src/ui/ColorField.tsx',
      // The palette paste refusal gives a hex example in copy, not a chrome color.
      'apps/web/src/theme-editor/sections/ColorsSection.tsx',
      'apps/web/src/specimen/InputSpecimens.tsx',
    ],
  },
  {
    name: 'a pixel font size',
    pattern: /font(-size)?:[^;]*\dpx|fontSize:\s*['"]?\d/,
    // Chart-theme typography uses OpenChart's numeric sizes; editor chrome uses tokens.
    allow: ['packages/core/src/theme/built-in.ts'],
  },
  {
    name: 'a native select or details element',
    pattern: /<(select|details)\b/,
  },
  { name: 'a native color or range input', pattern: /type=["'](color|range)["']/ },
  {
    name: 'a native file input',
    pattern: /type=["']file["']/,
    // Dropzone's hidden input behind its "Choose a file" button.
    allow: ['apps/web/src/ui/Dropzone.tsx'],
  },
  {
    name: 'an arrow or other unicode glyph used as an icon',
    pattern: /[↗→←↶↷↻×]/,
    extensions: ['.ts', '.tsx'],
    // Arithmetic signs in derive step labels ("Derived: Cost = Price × Units") are text.
    allow: [
      'packages/core/src/recipe/kinds/derive.ts',
      'packages/core/src/operations/recipe-derive.ts',
    ],
  },
  {
    name: 'an uppercase label',
    pattern: /text-transform:\s*uppercase|className=.*\buppercase\b/,
  },
  { name: 'a backdrop blur', pattern: /backdrop-filter|\bbackdrop-blur/ },
  {
    name: 'a Tailwind arbitrary color',
    pattern: /-\[(#|rgba?\(|hsla?\(|oklch\(|color-mix\()/,
  },
  { name: 'a Tailwind arbitrary font size', pattern: /\btext-\[\d/ },
  {
    name: 'a Tailwind opacity modifier on a color',
    pattern:
      /\b(bg|text|border|outline|ring|fill|stroke|divide|decoration|shadow|caret|accent)-[a-z][\w-]*\/\d/,
    extensions: ['.ts', '.tsx'],
  },
  {
    name: 'a token or calc in an arbitrary class value',
    // `--trigger-width` is React Aria's runtime width of an overlay's trigger, not a token.
    pattern: /-\[[^\]\s'"]*(var\(--|calc\()|-\(--(?!trigger-width\))/,
    extensions: ['.ts', '.tsx'],
  },
  {
    name: 'the chart font outside the chart',
    pattern: /\bfont-chart\b/,
    // Defined in the tokens, mapped in the theme, and set only on the element OpenChart renders into.
    allow: [
      'apps/web/src/styles/tokens.css',
      'apps/web/src/styles/app.css',
      'apps/web/src/editor/canvas/Preview.tsx',
      'apps/web/src/editor/SocialCanvas.tsx',
      // Set only on the element OpenChart renders into, as in the editor preview.
      'apps/web/src/theme-editor/ThemeSheet.tsx',
      // Off-screen image hosts render through OpenChart with the same font as the preview.
      'apps/web/src/editor/commands/image-export.ts',
    ],
  },
  {
    name: 'a style prop',
    pattern: /\bstyle=/,
    // Runtime values only: the swatch's color and the paper's width.
    allow: [
      // The iframe snippet is text for the author's page, not a style prop (RFC 11).
      'packages/core/src/embed-folder.ts',
      'apps/web/src/ui/ColorField.tsx',
      // The meter's fill is a share computed at runtime.
      'apps/web/src/ui/Meter.tsx',
      // Window spacing and grid tracks depend on scroll position and measured width.
      'apps/web/src/library/ChartWindow.tsx',
      'apps/web/src/editor/Canvas.tsx',
      // The sequence preview's width, from the folder's openstudio.json.
      'apps/web/src/editor/SequenceSteps.tsx',
      // The exact social frame, fit transform and measured note hit regions.
      'apps/web/src/editor/SocialCanvas.tsx',
      'apps/web/src/editor/canvas/SocialNote.tsx',
      // Palette strips read authored range or theme colors at runtime.
      'apps/web/src/ui/PalettePicker.tsx',
      // theme swatch chips read theme colors at runtime
      'apps/web/src/ui/ColorChips.tsx',
      // Reply swatches preview colors supplied in model-written inline code.
      'apps/web/src/assistant/ReplyText.tsx',
      // Panel widths the author drags and the grid columns they produce (DESIGN.md, Layout).
      'apps/web/src/editor/Shell.tsx',
      'apps/web/src/editor/OpeningChart.tsx',
      'apps/web/src/ui/Splitter.tsx',
      // The paper's runtime resize dimensions.
      'apps/web/src/editor/canvas/ResizeHandles.tsx',
      // The Splitter specimen's panel takes the width its splitter sets.
      'apps/web/src/specimen/ActionSpecimens.tsx',
      // Bar heights and marker positions are the map's values, known only at runtime.
      'apps/web/src/steps/visualize/refine/map/ScaleHistogram.tsx',
    ],
  },
  { name: 'a data-legacy attribute or selector', pattern: /data-legacy/ },
  { name: 'a studio.css import', pattern: /studio\.css/ },
];

function filesUnder(folder: string): string[] {
  const path = join(root, folder);
  if (!existsSync(path)) return [];
  return readdirSync(path).flatMap((name) => {
    const child = join(folder, name);
    if (unscannedFolders.includes(child) || /\.(?:test|test-support)\.tsx?$/.test(child)) return [];
    return statSync(join(root, child)).isDirectory() ? filesUnder(child) : [child];
  });
}

const files = folders
  .flatMap(filesUnder)
  .filter((file) => /\.(tsx?|css)$/.test(file))
  .sort();

function violations(rule: Rule): string[] {
  return files
    .filter((file) => !rule.allow?.includes(file))
    .filter((file) => !rule.extensions || rule.extensions.some((ext) => file.endsWith(ext)))
    .flatMap((file) =>
      readFileSync(join(root, file), 'utf8')
        .split('\n')
        .flatMap((line, index) =>
          rule.pattern.test(line)
            ? [`${relative(root, join(root, file))}:${index + 1} has ${rule.name}: ${line.trim()}`]
            : [],
        ),
    );
}

describe('design rules', () => {
  it('finds files in every folder it checks', () => {
    for (const folder of folders)
      expect(
        files.some((file) => file.startsWith(`${folder}/`)),
        folder,
      ).toBe(true);
  });

  it('every type class in className strings has a CSS utility', () => {
    const utilities = new Set(
      filesUnder('apps/web/src/styles')
        .filter((file) => file.endsWith('.css'))
        .flatMap((file) =>
          [...readFileSync(join(root, file), 'utf8').matchAll(/@utility\s+(type-[\w-]+)/g)].map(
            (match) => match[1],
          ),
        ),
    );
    const missing: string[] = [];
    for (const file of files.filter(
      (file) => file.startsWith('apps/web/src/') && /\.tsx?$/.test(file),
    )) {
      const source = readFileSync(join(root, file), 'utf8');
      const attributes = /className=(?:"[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\})/g;
      for (const attribute of source.matchAll(attributes)) {
        for (const [name] of attribute[0].matchAll(/(?<![\w-])type-[\w-]+/g)) {
          if (!utilities.has(name)) {
            const line = source.slice(0, attribute.index).split('\n').length;
            missing.push(`${file}:${line} has undefined ${name}`);
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('tells an upstream issue reference from a hex color', () => {
    const hex = rules.find((rule) => rule.name === 'a hex value outside the tokens')?.pattern;
    expect(
      [
        'color: #fff;',
        "fill: '#1a2b3c'",
        'bg-[#abc]',
        'see tryopendata/openchart#152',
        'repo#152',
      ].map((line) => hex?.test(line)),
    ).toEqual([true, true, true, false, false]);
  });

  it.each(rules.map((rule) => [rule.name, rule] as const))('no %s', (_, rule) => {
    expect(violations(rule)).toEqual([]);
  });
});
