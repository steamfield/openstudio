/** The file-to-site contract, including the publication decisions shared with embeds. */
import { readFileSync } from 'node:fs';
import { MAX_IMPORT_ROWS } from '@openstudio/core/document';
import { embedDocument } from '@openstudio/core/embed-document';
import { attachGeography } from '@openstudio/core/geography/attach';
import { drawnMap } from '@openstudio/core/geography/drawn-map';
import { newProject, parseProject, serializeProject } from '@openstudio/core/project';
import type { DataOrigin } from '@openstudio/core/project-format/types';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { themeSheetSpecs } from '@openstudio/core/samples/theme-sheet';
import { brokenFilterChart } from '@openstudio/core/test/fixtures/broken-recipe';
import { choroplethProject, WORLD_COUNTRIES } from '@openstudio/core/test/fixtures/map-geographies';
import { filteredPublication, ratesTable } from '@openstudio/core/test/fixtures/phase-3-projects';
import { pointMap } from '@openstudio/core/test/fixtures/publication-map';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
import { loadGeography } from '@openstudio/geography/load';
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

it('projects every reference pattern and theme sheet sample exactly as an embed does', async () => {
  const samples = [
    ...referencePatterns,
    ...themeSheetSpecs.map((spec, i) => ({ id: `theme sheet ${i}`, spec })),
  ];
  for (const { id, spec } of samples) {
    const text = serializeProject(newProject(spec));
    const published = embedDocument(parseProject(text), embed);
    expect(await readChart(text), id).toStrictEqual({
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

it('keeps the query and excludes withheld values from the whole result', async () => {
  const dataOrigin = { ...origin, preview: ['Estimate', 'Final'] };
  const text = serializeProject({ ...filteredPublication(), dataOrigin });
  const chart = await readChart(text);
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

it('returns authored alt, dark mode, the saved theme and only published sequence notes', async () => {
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
  expect(await readChart(text)).toStrictEqual({
    spec: embedDocument(parseProject(text), embed).spec,
    alt,
    altWritten: true,
    darkMode: 'auto',
    theme,
    sequence: springSequence(),
  });
});

it('draws a map with uploaded boundaries', async () => {
  const text = serializeProject({
    ...newProject(pointMap),
    geography: { source: { kind: 'embedded', name: 'Countries' } },
  });
  expect(await readChart(text)).toStrictEqual({
    spec: {
      ...embedDocument(parseProject(text), embed).spec,
      legend: { position: 'bottom-right' },
    },
    alt: 'Places. Point locations',
    altWritten: false,
    darkMode: 'off',
  });
});

it('matches a saved choropleth on the same boundaries as the embed', async () => {
  const text = serializeProject(choroplethProject());
  const attached = attachGeography(parseProject(text), await loadGeography('us-states'));
  const { spec, alt, darkMode } = embedDocument(attached, embed);
  expect(await readChart(text)).toStrictEqual({ spec, alt, darkMode, altWritten: false });
});

it('uses California for CA even when a US states file carries Canadian geometry', async () => {
  const project = choroplethProject({ rows: [{ State: 'CA', Rate: 2 }] });
  const file = JSON.parse(serializeProject(project));
  file.spec.geo = WORLD_COUNTRIES.geo;
  const { spec } = await readChart(JSON.stringify(file));
  expect(spec.data).toEqual([{ State: 'CA', Rate: 2, 'Region id': '06' }]);
  expect('geo' in spec && spec.geo.objectKey).toBe('states');
});

it('keeps unmatched places with a null region key when no place matches', async () => {
  const project = choroplethProject({ rows: [{ State: 'Atlantis', Rate: 4 }] });
  const { spec } = await readChart(serializeProject(project));
  expect(spec.data).toEqual([{ State: 'Atlantis', Rate: 4, 'Region id': null }]);
});

it('names the published symbols on bundled boundaries as the mount does', async () => {
  const project = chartProject('symbolMap', { rows: 2, refine: 0, geography: 'us-states' });
  const text = serializeProject(project);
  const attached = attachGeography(parseProject(text), await loadGeography('us-states'));
  const { spec } = embedDocument(attached, embed);
  if (!('type' in spec) || spec.type !== 'map') throw new Error('Expected a map.');
  const chart = await readChart(text);
  expect(chart.spec).toStrictEqual(drawnMap(spec));
});

it('rejects an unknown boundary set as a project format error', async () => {
  const file = JSON.parse(serializeProject(choroplethProject()));
  file.geography.source.id = 'atlantis';
  await expect(readChart(JSON.stringify(file))).rejects.toThrow(
    new ProjectFormatError(
      'This map uses the geography “atlantis”, which this version does not have. Update OpenStudio to open it.',
    ),
  );
});

it('keeps the JSON syntax error as the cause for empty text', async () => {
  await expect(readChart('')).rejects.toThrow(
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
  expect(readChart(text)).rejects.toThrow(new ProjectFormatError(notSaved)),
);

it('reports the writer of a newer project', async () => {
  const text = JSON.stringify({ format: 'openchart-studio', version: 99, writtenBy: '9.9.0' });
  await expect(readChart(text)).rejects.toThrow(new NewerProjectError('9.9.0'));
});

it('refuses stale observations from a broken recipe', async () => {
  const text = serializeProject(brokenFilterChart());
  await expect(readChart(text)).rejects.toThrow(
    new ProjectFormatError(
      'Showing previous data. Filter needs Region. Repair the recipe before using these rows.',
    ),
  );
});

it('names the required column missing from the published list', async () => {
  const text = serializeProject({ ...filteredPublication(), published: { columns: ['Year'] } });
  await expect(readChart(text)).rejects.toThrow(new EmbedRefusedError('Rate'));
});

it('passes through the import limit on saved rows', async () => {
  const project = newProject(ratesTable);
  project.spec = { ...ratesTable, data: Array(MAX_IMPORT_ROWS + 1).fill(ratesTable.data[0]) };
  await expect(readChart(serializeProject(project))).rejects.toThrow(
    new ImportRefusedError('Studio accepts up to 20,000 rows.'),
  );
});
