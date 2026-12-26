/** Guards the editor's operation-only write path and the shipped-data export path. */

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { operations } from '@openstudio/core/operations/registry';
import { expect, expectTypeOf, it } from 'vitest';
import type { EditorCommands } from './commands';

const ROOT = path.resolve(import.meta.dirname, '../../../../..');
const RUN_OPERATION = 'apps/web/src/editor/commands/run-operation.ts';
const REGISTRY = 'packages/core/src/operations/registry.ts';

interface Source {
  file: string;
  text: string;
}

function readSource(file: string): Source {
  return { file, text: readFileSync(path.join(ROOT, file), 'utf8') };
}

function sourceFiles(directory: string): string[] {
  return readdirSync(path.join(ROOT, directory), { withFileTypes: true }).flatMap((entry) => {
    const file = `${directory}/${entry.name}`;
    if (entry.isDirectory()) return sourceFiles(file);
    // Tests, their support files and fixtures can construct specs or inspect exported rows.
    return /\.tsx?$/.test(file) && !/\.(?:test|browser|test-support)\.tsx?$/.test(file)
      ? [file]
      : [];
  });
}

function finding(source: Source, index: number, message: string): string {
  const line = source.text.slice(0, index).split('\n').length;
  return `${source.file}:${line}: ${message}`;
}

function matches(source: Source, pattern: RegExp, message: string): string[] {
  return Array.from(source.text.matchAll(pattern), ({ index }) => finding(source, index, message));
}

function projectActionWrites(source: Source): string[] {
  const action = /\btype\s*:\s*['"]operationApplied['"](?!\s*;)/g;
  return matches(source, action, 'constructs operationApplied outside run-operation');
}

it('finds the editor, steps and operation tests it checks', () => {
  expect(sourceFiles('apps/web/src/steps').length).toBeGreaterThan(0);
  expect(sourceFiles('apps/web/src/editor').length).toBeGreaterThan(0);
  expect(sourceFiles('apps/web/src/steps').some((file) => file.endsWith('.tsx'))).toBe(true);
  expect(sourceFiles('apps/web/src/steps/publish').length).toBeGreaterThan(0);
  const tests = ['packages/core/src/operations', 'packages/core/src/recipe'].flatMap((directory) =>
    readdirSync(path.join(ROOT, directory)).filter((file) => /\.test\.ts$/.test(file)),
  );
  expect(tests.length).toBeGreaterThan(0);
});

it('constructs operationApplied only in run-operation', () => {
  const offenders = sourceFiles('apps/web/src')
    .sort()
    .filter((file) => file !== RUN_OPERATION)
    .map(readSource)
    .flatMap(projectActionWrites);
  expect(offenders).toEqual([]);
});

it('constructs outsideChartChanged exactly once in autosave and nowhere else', () => {
  const constructions = (source: Source) =>
    matches(
      source,
      /\btype\s*:\s*['"]outsideChartChanged['"](?!\s*;)/g,
      'constructs outsideChartChanged',
    );
  const autosave = 'apps/web/src/editor/autosave.ts';
  expect(constructions(readSource(autosave))).toEqual([
    expect.stringMatching(
      /^apps\/web\/src\/editor\/autosave\.ts:\d+: constructs outsideChartChanged$/,
    ),
  ]);
  const offenders = sourceFiles('apps/web/src')
    .filter((file) => file !== autosave)
    .map(readSource)
    .flatMap(constructions);
  expect(offenders).toEqual([]);
});

it('constructs boundariesAttached exactly once in autosave and nowhere else', () => {
  const constructions = (source: Source) =>
    matches(
      source,
      /\btype\s*:\s*['"]boundariesAttached['"](?!\s*;)/g,
      'constructs boundariesAttached',
    );
  const autosave = 'apps/web/src/editor/autosave.ts';
  expect(constructions(readSource(autosave))).toEqual([
    expect.stringMatching(
      /^apps\/web\/src\/editor\/autosave\.ts:\d+: constructs boundariesAttached$/,
    ),
  ]);
  const offenders = sourceFiles('apps/web/src')
    .filter((file) => file !== autosave)
    .map(readSource)
    .flatMap(constructions);
  expect(offenders).toEqual([]);
});

function specSpreads(source: Source): string[] {
  const spread =
    /(?<=[{,]\s*)\.\.\.\s*(?:(?:spec|chart|table|map|project)|\(\s*(?:spec|chart|table|map|project)\s*\))(?=\s*[,}])/g;
  return matches(source, spread, 'builds a spec with an object spread');
}

it('builds specs outside the step components', () => {
  const offenders = sourceFiles('apps/web/src/steps')
    .filter((file) => file.endsWith('.tsx'))
    .map(readSource)
    .flatMap(specSpreads);
  expect(offenders).toEqual([]);
});

it('exposes no legacy write commands', () => {
  expectTypeOf<
    Extract<'commit' | 'change' | 'editSource' | 'prepare', keyof EditorCommands>
  >().toBeNever();
});

function publishedRowReads(source: Source): string[] {
  const rawRows = /\b\w+\s*(?:\?\.|\.)\s*data\b|\b(?:project|present)\s*(?:\?\.|\.)\s*source\b/g;
  const bracketRows =
    /\b\w+\s*(?:\?\.\s*)?\[\s*['"]data['"]\s*\]|\b(?:project|present)\s*(?:\?\.\s*)?\[\s*['"]source['"]\s*\]/g;
  const destructuredRows =
    /\b(?:const|let)\s*\{[^{}]*\b(?:data|source)\b[^{}]*\}\s*=\s*(?:spec|chart|table|map|project)\b/g;
  const shippedBindings = new Set(
    Array.from(
      source.text.matchAll(/\bconst\s+([\w$]+)\s*=\s*shippedData\s*\(/g),
      ([, name]) => name,
    ),
  );
  const exports = [...source.text.matchAll(/\bexportCSV\s*\(\s*/g)].flatMap(
    ({ 0: call, index }) => {
      const argument = source.text.slice(index + call.length);
      if (/^shippedData\s*\(/.test(argument)) return [];
      const result = /^([\w$]+)\s*\.\s*rows\b/.exec(argument);
      return result && shippedBindings.has(result[1])
        ? []
        : [finding(source, index, 'exports CSV rows without shippedData')];
    },
  );
  return [
    ...matches(source, rawRows, 'reads rows without shippedData'),
    ...matches(source, bracketRows, 'reads rows without shippedData'),
    ...matches(source, destructuredRows, 'reads rows without shippedData'),
    ...exports,
  ];
}

it('reads published rows through shippedData', () => {
  const offenders = [
    'apps/web/src/editor/commands/downloads.ts',
    ...sourceFiles('apps/web/src/steps/publish'),
  ]
    .map(readSource)
    .flatMap(publishedRowReads);
  expect(offenders).toEqual([]);
});

it.each([
  {
    rule: 'an action assigned before dispatch',
    scan: projectActionWrites,
    invalid:
      "const action = { type: 'operationApplied' as const, project, label }; dispatch(action);",
    valid: "type Action = { type: 'operationApplied'; project: StudioProject; label: string };",
  },
  {
    rule: 'a parenthesized spec spread',
    scan: specSpreads,
    invalid: 'const preview = { ...(spec), animation: false };',
    valid: 'const preview = { ...spec.chrome, title };',
  },
  {
    rule: 'a bracket access to raw rows',
    scan: publishedRowReads,
    invalid: "const rows = spec['data'];",
    valid: 'const shipped = shippedData(project); exportCSV(shipped.rows);',
  },
])('flags $rule and permits the near miss', ({ scan, invalid, valid }) => {
  const file = 'apps/web/src/steps/example.tsx';
  expect(scan({ file, text: invalid })).toEqual([expect.stringContaining(`${file}:1:`)]);
  expect(scan({ file, text: valid })).toEqual([]);
});

it('names every registered operation in an operation test', () => {
  // Recipe operations are tested beside their step runners in packages/core/src/recipe.
  const names = new Set(
    ['packages/core/src/operations', 'packages/core/src/recipe'].flatMap((directory) =>
      readdirSync(path.join(ROOT, directory))
        .filter((file) => /\.test\.ts$/.test(file))
        .flatMap((file) =>
          Array.from(
            readSource(`${directory}/${file}`).text.matchAll(/(['"`])([\w.]+)\1/g),
            ([, , name]) => name,
          ),
        ),
    ),
  );
  expect(readSource('packages/core/src/operations/import-open-data.test.ts').text).toContain(
    "'data.importOpenData'",
  );
  const registry = readSource(REGISTRY);
  const offenders = Object.keys(operations)
    .filter((name) => !names.has(name))
    .map((name) =>
      finding(
        registry,
        registry.text.indexOf('export const operations'),
        `${name} has no operation test`,
      ),
    );
  expect(offenders).toEqual([]);
});

it('keeps reader output and agent proofs on the checked project paths', () => {
  const sources = [
    'apps/web/src',
    'apps/api/src/mcp',
    'apps/api/src/publish',
    'packages/core/src',
    'packages/assistant/src',
  ]
    .flatMap(sourceFiles)
    .map(readSource);
  // Include repeated calls in one module so a second, unchecked export cannot hide in a known file.
  const calls =
    /(?<!function )\b(imageSpec|exportFrame|tableExcerpt|imageFrame|shippedData|inspectPublication|projectEmbed|embedDocument|measuredReport|sequenceReport|buildAssistantContext|computeRows)\s*\(/g;
  const callers = sources
    .flatMap(({ file, text }) =>
      Array.from(text.matchAll(calls), ([, name]) => `${file} → ${name}`),
    )
    .sort();
  expect(callers).toEqual([
    'apps/api/src/mcp/change-tools.ts → measuredReport',
    'apps/api/src/mcp/chart-tools.ts → buildAssistantContext',
    'apps/api/src/mcp/inspect-tools.ts → computeRows',
    'apps/api/src/mcp/inspect-tools.ts → measuredReport',
    'apps/api/src/mcp/inspect-tools.ts → measuredReport',
    'apps/api/src/mcp/picture-size.ts → imageFrame',
    'apps/api/src/mcp/picture-size.ts → imageFrame',
    'apps/api/src/mcp/picture-size.ts → imageFrame',
    'apps/api/src/mcp/publication-summary.ts → inspectPublication',
    'apps/api/src/mcp/results.ts → measuredReport',
    'apps/api/src/mcp/results.ts → sequenceReport',
    'apps/api/src/mcp/settled.ts → imageFrame',
    'apps/api/src/publish/fallback.ts → exportFrame',
    'apps/api/src/publish/fallback.ts → tableExcerpt',
    'apps/api/src/publish/render.ts → embedDocument',
    'apps/web/src/assistant/assistant-preview.ts → buildAssistantContext',
    'apps/web/src/editor/commands/downloads.ts → embedDocument',
    'apps/web/src/editor/commands/downloads.ts → embedDocument',
    'apps/web/src/editor/commands/downloads.ts → shippedData',
    'apps/web/src/editor/commands/embed-download.ts → shippedData',
    'apps/web/src/editor/commands/embed-download.ts → tableExcerpt',
    'apps/web/src/editor/commands/image-export.ts → exportFrame',
    'apps/web/src/steps/data/PublishedData.tsx → inspectPublication',
    'apps/web/src/steps/publish/PublishStep.tsx → inspectPublication',
    'apps/web/src/steps/visualize/refine/map/match/combine-preview.ts → shippedData',
    'packages/assistant/src/tool-execution.ts → computeRows',
    'packages/core/src/embed-document.ts → projectEmbed',
    'packages/core/src/embed-document.ts → shippedData',
    'packages/core/src/evaluation/run.ts → shippedData',
    'packages/core/src/export-frame.ts → imageSpec',
    'packages/core/src/publication.ts → projectEmbed',
    'packages/core/src/published-folder.ts → embedDocument',
    'packages/core/src/published-folder.ts → shippedData',
    'packages/core/src/render-report/frames.ts → exportFrame',
    'packages/core/src/replacement-review.ts → inspectPublication',
    'packages/core/src/social-frame.ts → imageSpec',
    'packages/core/src/table/static-image.ts → imageSpec',
  ]);
});
