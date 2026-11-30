import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The checkable items of DESIGN.md's "Do not" list, run over every source file
 * in src. The node unit tests (`*.test.ts`) and src/test/fixtures are not scanned:
 * they hold fixture data and the patterns these rules look for. The `data-legacy` and `studio.css`
 * rules have no allowlist: the prototype editor is gone, and nothing may bring
 * its markup or stylesheet back.
 */

const root = join(import.meta.dirname, '..', '..');
const folders = ['src'];
const unscannedFolder = 'src/test/fixtures';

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
      'src/styles/tokens.css',
      'src/samples/patterns.ts',
      'src/ui/ColorField.tsx',
      'src/specimen/InputSpecimens.tsx',
    ],
  },
  { name: 'a pixel font size', pattern: /font(-size)?:[^;]*\dpx|fontSize:\s*['"]?\d/ },
  {
    name: 'a native select or details element',
    pattern: /<(select|details)\b/,
  },
  { name: 'a native color or range input', pattern: /type=["'](color|range)["']/ },
  {
    name: 'a native file input',
    pattern: /type=["']file["']/,
    // Dropzone's hidden input behind its "Choose a file" button.
    allow: ['src/ui/Dropzone.tsx'],
  },
  {
    name: 'an arrow or other unicode glyph used as an icon',
    pattern: /[↗→←↶↷↻×]/,
    extensions: ['.ts', '.tsx'],
  },
  {
    name: 'an uppercase label',
    pattern: /text-transform:\s*uppercase|className=.*\buppercase\b/,
  },
  { name: 'a spring animation', pattern: /type:\s*['"]spring['"]/ },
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
    allow: ['src/styles/tokens.css', 'src/styles/app.css', 'src/editor/canvas/Preview.tsx'],
  },
  {
    name: 'a style prop',
    pattern: /\bstyle=/,
    // Runtime values only: the swatch's color and the paper's width.
    allow: [
      'src/ui/ColorField.tsx',
      'src/editor/Canvas.tsx',
      // Palette strips read authored range or theme colors at runtime.
      'src/ui/PalettePicker.tsx',
      // Highlight swatches read the document's rendered series or theme color at runtime.
      'src/steps/visualize/refine/HighlightRows.tsx',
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
    if (child === unscannedFolder || child.endsWith('.test.ts')) return [];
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
  it('finds the files it checks', () => {
    expect(files.length).toBeGreaterThan(0);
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
