import { describe, expect, it } from 'vitest';
import { v1Fixture } from '../../test/fixtures/v1-fixtures';
import { chartProject } from '../../test/generate/charts';
import { ProjectFormatError } from '../errors';
import { serializeProject } from '../project';
import { ProjectUpgradeError } from './migrate-v1';
import { parseEnvelope } from './parse';
import type { DataOrigin } from './types';

/** A saved project's `dataOrigin` is checked when the file is opened, whatever its format version. */

// Literal provenance is the parser input, including malformed variants below.
const validOrigin: DataOrigin = {
  kind: 'opendata',
  title: 'US GDP by year',
  datasets: ['fred/gdp', 'bls/cpi-u'],
  sql: 'SELECT year, value FROM fred/gdp WHERE year > ?',
  params: ['2000', 3, true, null],
  retrievedAt: '2026-12-02T09:30:00.000Z',
  url: 'https://www.opendata.ai/datasets/fred/gdp',
};

/** A version 2 file as this build saves it, read back as JSON. */
function savedFile(): Record<string, unknown> {
  return JSON.parse(serializeProject(chartProject('bar', { refine: 0 })));
}

/** The error `open` throws, or null when it opens. */
function refusalOf(open: () => unknown): Error | null {
  try {
    open();
    return null;
  } catch (error) {
    if (error instanceof Error) return error;
    throw error;
  }
}

describe('opening a version 2 file with a data origin', () => {
  it('keeps a valid data origin and the rest of the project unchanged', () => {
    const file = { ...savedFile(), dataOrigin: validOrigin };
    expect(parseEnvelope(structuredClone(file))).toEqual(file);
  });

  it('opens a project without a data origin as before', () => {
    const file = savedFile();
    expect(parseEnvelope(structuredClone(file))).toEqual(file);
  });

  it.each<[string, string, unknown]>([
    ['a missing title', 'dataOrigin.title', { ...validOrigin, title: undefined }],
    [
      'a non-text datasets item',
      'dataOrigin.datasets',
      { ...validOrigin, datasets: ['fred/gdp', 7] },
    ],
    ['an sql that is not text', 'dataOrigin.sql', { ...validOrigin, sql: 42 }],
    ['an object in params', 'dataOrigin.params', { ...validOrigin, params: [{ year: 2000 }] }],
    ['a nested list in params', 'dataOrigin.params', { ...validOrigin, params: [[1, 2]] }],
    [
      'a retrievedAt that is not a date',
      'dataOrigin.retrievedAt',
      { ...validOrigin, retrievedAt: 'yesterday' },
    ],
    ['a javascript: url', 'dataOrigin.url', { ...validOrigin, url: 'javascript:alert(1)' }],
    ['a data origin that is a list', 'dataOrigin', [validOrigin]],
    ['a data origin that is null', 'dataOrigin', null],
  ])('refuses %s, naming the field', (_case, field, dataOrigin) => {
    const error = refusalOf(() => parseEnvelope({ ...savedFile(), dataOrigin }));
    expect(error).toBeInstanceOf(ProjectFormatError);
    expect(error?.message).toContain(`"${field}"`);
  });

  it('refuses a version 1 file with a bad data origin, naming the field', () => {
    const file = {
      ...structuredClone(v1Fixture('line').value),
      dataOrigin: { ...validOrigin, url: 'ftp://x' },
    };
    const error = refusalOf(() => parseEnvelope(file));
    expect(error).toBeInstanceOf(ProjectUpgradeError);
    expect(error?.message).toContain('"dataOrigin.url"');
  });

  it('keeps a valid data origin when upgrading a version 1 file', () => {
    const file = { ...structuredClone(v1Fixture('line').value), dataOrigin: validOrigin };
    expect(parseEnvelope(file).dataOrigin).toEqual(validOrigin);
  });
});

it.each([
  [
    'a whitespace-only title',
    { ...validOrigin, title: ' \n\t' },
    '"dataOrigin.title" field must be non-empty text.',
  ],
  [
    'an empty dataset name',
    { ...validOrigin, datasets: [''] },
    '"dataOrigin.datasets" field must be a non-empty list of dataset names.',
  ],
  [
    'a whitespace-only dataset name',
    { ...validOrigin, datasets: ['fred/gdp', ' \t'] },
    '"dataOrigin.datasets" field must be a non-empty list of dataset names.',
  ],
])('refuses %s with its exact provenance message', (_name, dataOrigin, message) => {
  expect(() => parseEnvelope({ ...savedFile(), dataOrigin })).toThrow(
    new ProjectFormatError(`The project's ${message}`),
  );
});

describe('refusing a bad data origin', () => {
  it.each<[string, Record<string, unknown>, string]>([
    ['a kind other than opendata', { kind: 'csv' }, `"dataOrigin.kind" field must be 'opendata'.`],
    ['an empty title', { title: '' }, `"dataOrigin.title" field must be non-empty text.`],
    [
      'an empty datasets list',
      { datasets: [] },
      `"dataOrigin.datasets" field must be a non-empty list of dataset names.`,
    ],
    ['an empty sql', { sql: '' }, `"dataOrigin.sql" field must be the query text.`],
    ['a whitespace-only sql', { sql: ' \n\t' }, `"dataOrigin.sql" field must be the query text.`],
    [
      'a NaN param',
      { params: [Number.NaN] },
      `"dataOrigin.params" field must be a list of text, numbers, true, false or null.`,
    ],
    [
      'an Infinity param',
      { params: [1, Number.POSITIVE_INFINITY] },
      `"dataOrigin.params" field must be a list of text, numbers, true, false or null.`,
    ],
    [
      'a date without a time',
      { retrievedAt: '2026-12-02' },
      `"dataOrigin.retrievedAt" field must be a date and time such as 2026-12-02T09:30:00Z.`,
    ],
    [
      'an invalid credit',
      { originalCredit: 42 },
      '"dataOrigin.originalCredit" field must be non-empty text.',
    ],
    ['an ftp url', { url: 'ftp://x' }, `"dataOrigin.url" field must be an http or https address.`],
  ])('refuses %s, saying what the field must be', (_case, change, expected) => {
    const open = () => parseEnvelope({ ...savedFile(), dataOrigin: { ...validOrigin, ...change } });
    const error = refusalOf(open);
    expect(error).toBeInstanceOf(ProjectFormatError);
    expect(error?.message).toBe(`The project's ${expected}`);
  });
});
