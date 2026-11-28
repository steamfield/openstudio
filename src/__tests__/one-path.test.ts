// Lane a adds the EditorCommands expectTypeOf case after removing commit, change,
// editSource and prepare. A failing type assertion would break the scaffold's typecheck.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { operations } from '../core/operations/registry';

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
  const calls = [...source.text.matchAll(/(?<![\w$.])([\w$]+)\s*\(/g)].filter(([, name]) =>
    bindings.has(name),
  );
  const members = [
    ...source.text.matchAll(/\b(useEditor\s*\(\s*\)|[\w$]+)\s*(?:\?\.|\.)\s*(commit|change)\s*\(/g),
  ].filter(([, receiver]) => receiver.includes('(') || editorObjects.has(receiver));
  return [...calls, ...members].map((call) =>
    finding(source, call.index, 'calls a legacy commit or change command from useEditor()'),
  );
}

it('dispatches project changes only in run-operation and uses operations from editor hooks', () => {
  const action =
    /\bdispatch\s*\(\s*\{[^{}]*?\btype\s*:\s*['"](operationApplied|projectCommitted|specChanged)['"]/g;
  const offenders = [...sourceFiles('src/steps'), ...sourceFiles('src/editor')]
    .sort()
    .filter((file) => file !== RUN_OPERATION)
    .map(readSource)
    .flatMap((source) => [
      ...Array.from(source.text.matchAll(action), ({ 1: type, index }) =>
        finding(source, index, `dispatches ${type} outside run-operation`),
      ),
      ...editorCommandCalls(source),
    ]);
  expect(offenders).toEqual([]);
});

it('builds specs outside the step components', () => {
  const spread = /(?<=[{,]\s*)\.\.\.\s*(?:spec|chart|table|map|project)(?=\s*[,}])/g;
  const offenders = sourceFiles('src/steps')
    .filter((file) => file.endsWith('.tsx'))
    .map(readSource)
    .flatMap((source) => matches(source, spread, 'builds a spec with an object spread'));
  expect(offenders).toEqual([]);
});

function publishedRowReads(source: Source): string[] {
  const rawRows = /\b\w+\s*(?:\?\.|\.)\s*data\b|\b(?:project|present)\s*(?:\?\.|\.)\s*source\b/g;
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
