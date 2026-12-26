/** The file-to-site contract, including the publication decisions shared with embeds. */
import { readFileSync } from 'node:fs';
import { MAX_IMPORT_ROWS } from '@openstudio/core/document';
import { embedDocument } from '@openstudio/core/embed-document';
import { newProject, parseProject, serializeProject } from '@openstudio/core/project';
import type { DataOrigin } from '@openstudio/core/project-format/types';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { themeSheetSpecs } from '@openstudio/core/samples/theme-sheet';
import { brokenFilterChart } from '@openstudio/core/test/fixtures/broken-recipe';
import { filteredPublication, ratesTable } from '@openstudio/core/test/fixtures/phase-3-projects';
import { pointMap } from '@openstudio/core/test/fixtures/publication-map';
import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
import { expect, expectTypeOf, it } from 'vitest';
import {
  EmbedRefusedError,
  ImportRefusedError,
  NewerProjectError,
  OPENCHART_VERSION,
  ProjectFormatError,
  readChart,
} from './index';

const embed = { runtime: 'test', width: 720 };
const notSaved = 'This is not a chart saved by OpenStudio.';

it('matches the installed OpenChart version and the packed public types', () => {
  const manifest = new URL(
    '../node_modules/@opendata-ai/openchart-core/package.json',
    import.meta.url,
  );
  expect(OPENCHART_VERSION).toBe(JSON.parse(readFileSync(manifest, 'utf8')).version);
  expectTypeOf<typeof import('./index')>().toEqualTypeOf<typeof import('../public')>();
});

it('projects every reference pattern and theme sheet sample exactly as an embed does', () => {
  const samples = [
    ...referencePatterns,
    ...themeSheetSpecs.map((spec, i) => ({ id: `theme sheet ${i}`, spec })),
  ];
  for (const { id, spec } of samples) {
    const text = serializeProject(newProject(spec));
    const published = embedDocument(parseProject(text), embed);
    expect(readChart(text), id).toStrictEqual({
      spec: published.spec,
      alt: published.alt,
      altWritten: false,
      darkMode: 'off',
      ...(id.startsWith('theme sheet') ? {} : { theme: { id: 'clarity', name: 'Clarity' } }),
    });
  }
});

const origin: DataOrigin = {
  kind: 'opendata',
  title: 'Rates',
  datasets: ['test/rates'],
  sql: `select * from "test/rates" where Year > ? and Region = 'North'`,
  params: [2020],
  retrievedAt: '2026-12-01T12:00:00Z',
  url: 'https://example.org/test/rates',
};

it('keeps the query and excludes withheld values from the whole result', () => {
  const dataOrigin = { ...origin, preview: ['Estimate', 'Final'] };
  const text = serializeProject({ ...filteredPublication(), dataOrigin });
  const chart = readChart(text);
  expect(chart.origin).toStrictEqual(origin);
  expect(chart.spec.data).toEqual([
    { Year: '2023', Rate: 0.2 },
    { Year: '2025', Rate: 0.3 },
  ]);
  const withoutSql = JSON.stringify({ ...chart, origin: { ...chart.origin, sql: undefined } });
  for (const cell of [
    'Estimate',
    'Private',
    'Final',
    'North',
    'South',
    'row-a',
    'row-b',
    'row-c',
  ]) {
    expect(text).toContain(cell);
    expect(withoutSql).not.toContain(cell);
  }
});

it('returns authored alt, dark mode, the saved theme and only published sequence notes', () => {
  const project = monthlyRates();
  const sequence = springSequence();
  sequence.annotations?.push({ id: 'draft', type: 'text', text: 'Draft', x: '2024-01-01', y: 51 });
  const theme = { id: 'site', name: 'Site' };
  const alt = 'Monthly rates by region.';
  const text = serializeProject({
    ...project,
    sequence,
    spec: { ...project.spec, a11y: { description: alt } },
    theme: { ref: theme, darkMode: 'auto' },
  });
  expect(readChart(text)).toStrictEqual({
    spec: embedDocument(parseProject(text), embed).spec,
    alt,
    altWritten: true,
    darkMode: 'auto',
    theme,
    sequence: springSequence(),
  });
});

it('draws a map with uploaded boundaries', () => {
  const text = serializeProject({
    ...newProject(pointMap),
    geography: { source: { kind: 'embedded', name: 'Countries' } },
  });
  expect(readChart(text)).toStrictEqual({
    spec: embedDocument(parseProject(text), embed).spec,
    alt: 'Places. Point locations',
    altWritten: false,
    darkMode: 'off',
  });
});

it('refuses a bundled map with directions for a site author', () => {
  const text = serializeProject({
    ...newProject(pointMap),
    geography: { source: { kind: 'bundled', id: 'world-countries' } },
  });
  expect(() => readChart(text)).toThrow(
    new ProjectFormatError(
      "This map can't be drawn from its file yet. Export it as an image, or embed it.",
    ),
  );
});

it('keeps the JSON syntax error as the cause for empty text', () => {
  expect(() => readChart('')).toThrow(
    expect.objectContaining({
      name: 'ProjectFormatError',
      message: notSaved,
      cause: expect.any(SyntaxError),
    }),
  );
});

it.each([
  ['null', 'null'],
  ['an array', '[]'],
  ['a bare spec', JSON.stringify(ratesTable)],
])('refuses %s instead of importing it as a chart', (_, text) =>
  expect(() => readChart(text)).toThrow(new ProjectFormatError(notSaved)),
);

it('reports the writer of a newer project', () => {
  const text = JSON.stringify({ format: 'openchart-studio', version: 99, writtenBy: '9.9.0' });
  expect(() => readChart(text)).toThrow(new NewerProjectError('9.9.0'));
});

it('refuses stale observations from a broken recipe', () => {
  const text = serializeProject(brokenFilterChart());
  expect(() => readChart(text)).toThrow(
    new ProjectFormatError(
      'Showing previous data. Filter needs Region. Repair the recipe before using these rows.',
    ),
  );
});

it('names the required column missing from the published list', () => {
  const text = serializeProject({ ...filteredPublication(), published: { columns: ['Year'] } });
  expect(() => readChart(text)).toThrow(new EmbedRefusedError('Rate'));
});

it('passes through the import limit on saved rows', () => {
  const project = newProject(ratesTable);
  project.spec = { ...ratesTable, data: Array(MAX_IMPORT_ROWS + 1).fill(ratesTable.data[0]) };
  expect(() => readChart(serializeProject(project))).toThrow(
    new ImportRefusedError('Studio accepts up to 20,000 rows.'),
  );
});
