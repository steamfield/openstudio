import { expect, it } from 'vitest';
import type { EmbedDocument } from './embed-document';
import { readEmbedDocument } from './read-embed-document';

const document: EmbedDocument = {
  format: 'openstudio-embed',
  version: 1,
  runtime: 'hash',
  title: 'Rates',
  alt: 'Yearly rates',
  width: 640,
  darkMode: 'off',
  getTheData: false,
  // Keep the imported channels and metadata that this test reads.
  spec: {
    mark: 'line',
    data: [
      { Year: 2023, Rate: 2 },
      { Year: 2025, Rate: 4 },
    ],
    encoding: { x: { field: 'Year', type: 'ordinal' }, y: { field: 'Rate', type: 'quantitative' } },
  },
};

it('reads back the whole embed document', () => {
  const doc = structuredClone(document);
  expect(readEmbedDocument(JSON.stringify(doc))).toEqual(doc);
});

it.each([
  [{ format: 'openchart-studio', version: 1 }, '"openchart-studio"'],
  [null, 'null'],
  [[], '[]'],
  ['openstudio-embed', '"openstudio-embed"'],
  [{ version: 1 }, 'undefined'],
])('names a wrong document format for %j', (value, received) => {
  expect(() => readEmbedDocument(JSON.stringify(value))).toThrow(
    new Error(`Wrong embed format: expected "openstudio-embed", received ${received}.`),
  );
});

it('rejects a newer document version with its reason', () => {
  expect(() =>
    readEmbedDocument(JSON.stringify({ format: 'openstudio-embed', version: 2 })),
  ).toThrow(new Error('Unsupported embed version: 2.'));
});

it('rejects malformed JSON with its reason and original cause', () => {
  expect(() => readEmbedDocument('{')).toThrow(new Error('Malformed embed JSON.'));
  try {
    readEmbedDocument('{');
  } catch (error) {
    expect(error).toHaveProperty('cause', expect.any(SyntaxError));
  }
});

it('rejects a malformed spec before the runtime tries to mount it', () => {
  const doc = structuredClone(document);
  expect(() => readEmbedDocument(JSON.stringify({ ...doc, spec: {} }))).toThrow(
    new Error(
      'Invalid embed spec at "/mark": Spec error: spec must have a "mark" field for charts, a "layer" array for layered charts, or a "type" field for tables/graphs/sankey/tilemap/map/barlist/race',
    ),
  );
});

it.each([
  ['runtime', 12, 'a string'],
  ['title', null, 'a string'],
  ['alt', [], 'a string'],
  ['darkMode', 'dark', '"off", "auto" or "force"'],
  ['width', 0, 'a finite positive number'],
  ['width', -1, 'a finite positive number'],
  ['width', null, 'a finite positive number'],
  ['getTheData', 'yes', 'a boolean'],
])('names an invalid %s field and its required value', (field, value, expected) => {
  const doc = structuredClone(document);
  expect(() => readEmbedDocument(JSON.stringify({ ...doc, [field]: value }))).toThrow(
    new Error(`Invalid embed field "${field}": expected ${expected}.`),
  );
});

it('reads a v9 chart from an older embed', () => {
  const spec = { ...document.spec, type: 'chart' };
  expect(readEmbedDocument(JSON.stringify({ ...document, spec }))).toEqual(document);
});
