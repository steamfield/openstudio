/** Verifies real case selection and diagnostic filenames for malformed files. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { loadModelCases } from './case-files';

it('resolves a relative glob against model-cases', () => {
  expect(loadModelCases('revenue-title.json')).toEqual([
    {
      name: 'Revenue title',
      project: 'revenue.studio.json',
      request: 'Title this Annual revenue',
      tags: ['text'],
      expect: { pointers: { '/spec/chrome/title': 'Annual revenue' } },
    },
  ]);
});

it.each([
  { body: '{', message: "Expected property name or '}' in JSON at position 1 (line 1 column 2)" },
  { body: '{}', message: 'Model case: name must be a non-empty string.' },
])('includes the filename when parsing $body fails', ({ body, message }) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'assistant-cases-'));
  const file = path.join(directory, 'bad.json');
  try {
    writeFileSync(file, body);
    expect(() => loadModelCases(file)).toThrowError(new Error(`${file}: ${message}`));
  } finally {
    rmSync(directory, { recursive: true });
  }
});
