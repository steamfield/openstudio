/** Guards the editor's operation-only write path and the shipped-data export path. */

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, expectTypeOf, it } from 'vitest';
import { operations } from '../core/operations/registry';
import type { EditorCommands } from '../editor/commands';

const ROOT = path.resolve(import.meta.dirname, '../..');
const RUN_OPERATION = 'src/editor/run-operation.ts';
const REGISTRY = 'src/core/operations/registry.ts';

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
    // Browser tests and their fixtures can construct specs or inspect exported rows.
    return /\.tsx?$/.test(file) && !/\.(?:test|browser)\.tsx?$/.test(file) ? [file] : [];
  });
}

function finding(source: Source, index: number, message: string): string {
  const line = source.text.slice(0, index).split('\n').length;
  return `${source.file}:${line}: ${message}`;
}

function matches(source: Source, pattern: RegExp, message: string): string[] {
  return Array.from(source.text.matchAll(pattern), ({ index }) => finding(source, index, message));
}

function editorCommandCalls(source: Source): string[] {
  const bindings = new Set<string>();
  const destructured = /\b(?:const|let)\s*\{([^{}]*)\}\s*=\s*useEditor\s*\(\s*\)/g;
  for (const [, names] of source.text.matchAll(destructured)) {
    for (const [, command, alias] of names.matchAll(
      /(?:^|,)\s*(commit|change)\b(?:\s*:\s*([\w$]+))?/g,
    )) {
      bindings.add(alias ?? command);
    }
  }
  const editorObjects = new Set(
    Array.from(
      source.text.matchAll(/\b(?:const|let)\s+([\w$]+)\s*=\s*useEditor\s*\(\s*\)/g),
      ([, name]) => name,
    ),
  );
  const calls = [
    ...source.text.matchAll(/(?<![\w$.])([\w$]+)\s*\(/g),
    ...source.text.matchAll(/=\s*\{\s*([\w$]+)\s*\}/g),
  ].filter(([, name]) => bindings.has(name));
  const members = [
    ...source.text.matchAll(/\b(useEditor\s*\(\s*\)|[\w$]+)\s*(?:\?\.|\.)\s*(commit|change)\s*\(/g),
  ].filter(([, receiver]) => receiver.includes('(') || editorObjects.has(receiver));
  return [...calls, ...members].map((call) =>
    finding(
      source,
      call.index,
      'calls or forwards a legacy commit or change command from useEditor()',
    ),
  );
}

function projectActionWrites(source: Source): string[] {
  const action = /\btype\s*:\s*['"](operationApplied|projectCommitted|specChanged)['"](?!\s*;)/g;
  return Array.from(source.text.matchAll(action), ({ 1: type, index }) =>
    finding(source, index, `constructs ${type} outside run-operation`),
  );
}

it('dispatches project changes only in run-operation and uses operations from editor hooks', () => {
  const offenders = [...sourceFiles('src/steps'), ...sourceFiles('src/editor')]
    .sort()
    .filter((file) => file !== RUN_OPERATION)
    .map(readSource)
    .flatMap((source) => [...projectActionWrites(source), ...editorCommandCalls(source)]);
  expect(offenders).toEqual([]);
});

function specSpreads(source: Source): string[] {
  const spread =
    /(?<=[{,]\s*)\.\.\.\s*(?:(?:spec|chart|table|map|project)|\(\s*(?:spec|chart|table|map|project)\s*\))(?=\s*[,}])/g;
  return matches(source, spread, 'builds a spec with an object spread');
}

it('builds specs outside the step components', () => {
  const offenders = sourceFiles('src/steps')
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
  const offenders = ['src/editor/downloads.ts', ...sourceFiles('src/steps/publish')]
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
  const file = 'src/steps/example.tsx';
  expect(scan({ file, text: invalid })).toEqual([expect.stringContaining(`${file}:1:`)]);
  expect(scan({ file, text: valid })).toEqual([]);
});

it('names every registered operation in an operation test', () => {
  const names = new Set(
    readdirSync(path.join(ROOT, 'src/__tests__'))
      .filter((file) => /^operations-.*\.test\.ts$/.test(file))
      .flatMap((file) =>
        Array.from(
          readSource(`src/__tests__/${file}`).text.matchAll(/(['"`])([\w.]+)\1/g),
          ([, , name]) => name,
        ),
      ),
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
