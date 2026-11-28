import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The checkable items of DESIGN.md's "Do not" list, run over the new interface.
 * The prototype (src/studio.css and the components it styles) is outside these
 * folders until it is removed.
 */

const root = join(import.meta.dirname, '..', '..');
const folders = ['src/ui', 'src/specimen', 'src/editor', 'src/steps'];

interface Rule {
  name: string;
  pattern: RegExp;
  /** Limit the rule to files with these extensions. */
  extensions?: string[];
  /** Files, relative to the repo root, where the pattern is allowed. */
  allow?: string[];
  /** Limit the rule to these folders. */
  folders?: string[];
}

/**
 * Phase 3's interim step bodies, which still mount a prototype panel inside
 * `data-legacy` until their lane replaces it. The phase landing empties this.
 */
const INTERIM_LEGACY = [
  'src/editor/RecoveryScreen.tsx',
  'src/editor/canvas/ObservationDetails.tsx',
  'src/steps/data/DataStep.tsx',
  'src/steps/data/SampleList.tsx',
  'src/steps/publish/PublishStep.tsx',
  'src/steps/visualize/annotate/AnnotateTab.tsx',
  'src/steps/visualize/chart-type/ChartTypeTab.tsx',
  'src/steps/visualize/layout/LayoutTab.tsx',
  'src/steps/visualize/refine/ChartRefine.tsx',
  'src/steps/visualize/refine/MapRefine.tsx',
  'src/steps/visualize/refine/TableRefine.tsx',
];

const rules: Rule[] = [
  {
    name: 'a hex value outside the tokens',
    pattern: /#[0-9a-fA-F]{3,8}\b/,
    // A color field holds and normalizes chart colors, and its specimen shows one.
    allow: ['src/ui/ColorField.tsx', 'src/specimen/InputSpecimens.tsx'],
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
    name: 'a style prop',
    pattern: /\bstyle=/,
    // Runtime values only: the swatch's color, the slider's filled length and the paper's width.
    allow: ['src/ui/ColorField.tsx', 'src/ui/Slider.tsx', 'src/editor/Canvas.tsx'],
  },
  {
    name: 'a data-legacy wrapper',
    pattern: /data-legacy/,
    extensions: ['.tsx'],
    folders: ['src/editor', 'src/steps'],
    allow: INTERIM_LEGACY,
  },
  {
    name: 'an import of a prototype module',
    pattern:
      /from '(\.\.\/)+(ChartControls|TableMapControls|Inspector|PreparationPanel|DataEditor|PreparedTable|ReaderPanel|PatternThumbnail|Workbench|Sheet)'/,
    folders: ['src/editor', 'src/steps'],
    allow: INTERIM_LEGACY,
  },
];

function filesUnder(folder: string): string[] {
  const path = join(root, folder);
  if (!existsSync(path)) return [];
  return readdirSync(path).flatMap((name) => {
    const child = join(folder, name);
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
    .filter((file) => !rule.folders || rule.folders.some((folder) => file.startsWith(`${folder}/`)))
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

  it.each(rules.map((rule) => [rule.name, rule] as const))('no %s', (_, rule) => {
    expect(violations(rule)).toEqual([]);
  });
});
