import { validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { deriveChartType } from '../../src/chart-type';
import { CHART_TYPES } from '../../src/chart-types/registry';
import type { GalleryTypeId } from '../../src/chart-types/types';
import { featureIndex } from '../../src/geography/feature-index';
import { matchRegions } from '../../src/geography/match';
import { REGION_KEY_FIELD } from '../../src/geography/types';
import { parseProject, serializeProject } from '../../src/project';
import { mapOf } from '../../src/spec-kind';
import { chartFixture, chartProject, pastedProject } from './charts';
import { GENERATED_SETS } from './map-sets';
import { STATE_PLACES } from './places-us';
import { rankingTable, timeSeriesTable } from './tables-series';

const TYPES = CHART_TYPES.map(({ id }) => id);

describe('every chart type', () => {
  it('covers the whole gallery', () => {
    expect(TYPES).toHaveLength(21);
  });

  it.each(TYPES)('%s: a valid project that parses and round-trips', (type) => {
    const project = chartProject(type);
    const text = serializeProject(project);
    expect(project.chartType).toBe(type);
    expect(deriveChartType(project.spec)).toBe(type);
    expect(validateSpec(project.spec)).toMatchObject({ valid: true });
    // A bundled map saves without its boundaries, so the reopened project is the saved one.
    expect(serializeProject(parseProject(text))).toBe(text);
  });

  it.each(TYPES)(
    '%s: the same seed gives the same project and another seed gives other data',
    (type) => {
      expect(chartProject(type, { seed: 21 })).toEqual(chartProject(type, { seed: 21 }));
      expect(chartProject(type, { seed: 21 }).source).not.toEqual(
        chartProject(type, { seed: 22 }).source,
      );
    },
  );

  it.each(TYPES)('%s: survives many seeds with every setting changed and a blank cell', (type) => {
    const missing = type === 'histogram' ? 0 : 1;
    for (let seed = 1; seed <= 8; seed++) {
      const project = chartProject(type, { seed, refine: 6, missing });
      expect(parseProject(serializeProject(project)).chartType).toBe(type);
    }
  });
});

describe('built the way a person builds it', () => {
  it('starts from the pasted table, with its rows and stable row ids', () => {
    const fixture = chartFixture('bar', { seed: 4 });
    const withoutIds = fixture.project.source.map(({ _rowId, ...row }) => row);
    expect(withoutIds).toEqual(fixture.table.rows);
    expect(fixture.project.source.map((row) => row._rowId)).toEqual(
      fixture.table.rows.map((_, index) => `row-${index + 1}`),
    );
  });

  it('is a table chart before any type is chosen, holding the pasted columns', () => {
    const table = rankingTable({ seed: 4 });
    const pasted = pastedProject(table);
    expect(pasted.chartType).toBe('table');
    expect(pasted.source.map(({ _rowId, ...row }) => row)).toEqual(table.rows);
  });

  it('writes the title, subtitle, source, notes and byline a newsroom would', () => {
    const { project, table } = chartFixture('line', { seed: 3 });
    expect(project.spec.chrome).toEqual({
      title: table.text.title,
      subtitle: table.text.subtitle,
      source: table.text.source,
      footer: table.text.note,
      byline: table.text.byline,
    });
    expect(table.text.title).toMatch(/, \d{4} to \d{4}$/);
  });

  it('changes Refine settings the type offers, and none when asked for none', () => {
    const defaults = chartProject('column', { seed: 9, refine: 0 });
    const refined = chartProject('column', { seed: 9, refine: 3 });
    expect(refined.spec).not.toEqual(defaults.spec);
    expect(refined.source).toEqual(defaults.source);
  });

  it('never asks a chart with series to merge them into one color', () => {
    for (let seed = 1; seed <= 6; seed++) {
      expect(() => chartProject('line', { seed, refine: 6 })).not.toThrow();
    }
  });
});

describe('pinning what a test asserts on', () => {
  it('uses the title, subtitle, source, notes and byline it is given', () => {
    const project = chartProject('area', {
      title: 'Gas prices ease',
      subtitle: 'Dollars per gallon',
      source: 'Energy Information Administration',
      notes: 'Regular grade.',
      byline: 'Dana Reyes',
    });
    expect(project.spec.chrome).toEqual({
      title: 'Gas prices ease',
      subtitle: 'Dollars per gallon',
      source: 'Energy Information Administration',
      footer: 'Regular grade.',
      byline: 'Dana Reyes',
    });
  });

  it('has exactly the row count asked for, split across the series', () => {
    expect(chartProject('line', { rows: 12, series: 2 }).source).toHaveLength(12);
    expect(chartProject('bar', { rows: 5 }).source).toHaveLength(5);
    expect(chartProject('choropleth', { rows: 9 }).source).toHaveLength(9);
    expect(chartProject('pie', { rows: 3 }).source).toHaveLength(3);
  });

  it('refuses a row count the series cannot share, saying how to fix it', () => {
    expect(() => chartProject('line', { rows: 10 })).toThrow(
      'A line chart with 3 series needs a row count that is a multiple of 3, not 10. Pass `series` to change the number of series.',
    );
  });

  it('draws from the measure it is given', () => {
    const { project } = chartFixture('column', { measure: 'unemployment' });
    expect(Object.keys(project.source[0])).toContain('Unemployment rate');
  });

  it('builds from a table a test supplies', () => {
    const table = timeSeriesTable({ seed: 2, entityNames: ['Ohio'], yearCount: 4 });
    const { project } = chartFixture('column', { table });
    expect(project.source.map((row) => row.Year)).toEqual(['2021', '2022', '2023', '2024']);
    expect(project.source.map((row) => row.State)).toEqual(['Ohio', 'Ohio', 'Ohio', 'Ohio']);
  });

  it('leaves the number of blank cells it was told to', () => {
    const { project } = chartFixture('bar', { missing: 2 });
    const blank = project.source.filter(
      (row) => row['Median home price'] === null || Object.values(row).includes(null),
    );
    expect(blank).toHaveLength(2);
  });

  it('applies its own edits last, over whatever was generated', () => {
    const project = chartProject('bar', {
      title: 'Generated title',
      edits: [{ name: 'text.set', input: { key: 'title', text: 'Pinned title' } }],
    });
    expect(project.spec.chrome?.title).toBe('Pinned title');
  });

  it('names the operation that refuses an edit that does not fit the chart', () => {
    expect(() =>
      chartProject('pie', {
        edits: [{ name: 'axis.setTitle', input: { axis: 'y', title: 'Share' } }],
      }),
    ).toThrow(/chartFixture\('pie', seed 20240611\): axis\.setTitle was refused \(refused\)/);
  });

  it('starts in the theme it is given', () => {
    const project = chartProject('bar', {
      theme: { id: 'wire', name: 'Wire', config: {}, footer: { attribution: true } },
    });
    expect(project.theme?.ref?.id).toBe('wire');
  });
});

describe('notes on a chart', () => {
  it('adds the number of text notes asked for on a chart with a time axis', () => {
    const project = chartProject('line', { annotations: 2 });
    const notes =
      (project.spec as { annotations?: { type: string; text: string }[] }).annotations ?? [];
    expect(notes.map(({ type }) => type)).toEqual(['text', 'text']);
    expect(new Set(notes.map(({ text }) => text)).size).toBe(2);
  });

  it('refuses a note on a chart type whose axes a generated table cannot anchor', () => {
    expect(() => chartProject('pie', { annotations: 1 })).toThrow(
      'Notes anchor on a label and a value, so pie charts cannot take them from a generated table.',
    );
  });
});

describe('maps', () => {
  it('matches every state of a choropleth to the region with its FIPS code', () => {
    const { project, table } = chartFixture('choropleth');
    const map = mapOf(project.spec);
    expect(project.geography).toMatchObject({
      source: { kind: 'bundled', id: 'us-states' },
      match: { columns: ['State'] },
    });
    expect(map?.data.map((row) => [row.State, row[REGION_KEY_FIELD]])).toEqual(
      table.rows.map((row) => [
        row.State,
        STATE_PLACES.find(({ name }) => name === row.State)?.fips,
      ]),
    );
    expect(map?.data).toHaveLength(51);
  });

  it.each(['us-counties', 'world-countries', 'europe-countries'] as const)(
    'draws a %s choropleth with every place matched',
    (geography) => {
      const { project } = chartFixture('choropleth', { geography });
      const set = GENERATED_SETS(geography);
      const { keys } = matchRegions(
        project.source,
        project.geography?.match ?? { columns: [] },
        featureIndex(set?.geo ?? { features: {} }),
      );
      expect(project.geography?.source).toEqual({ kind: 'bundled', id: geography });
      expect(keys.every((key) => key !== null)).toBe(true);
    },
  );

  it('places a symbol map by the cities latitude and longitude, sized by population', () => {
    const { project, table } = chartFixture('symbolMap', { rows: 6 });
    const points = mapOf(project.spec)?.points;
    expect(project.source).toHaveLength(6);
    expect(table.columns).toEqual(['City', 'State', 'Latitude', 'Longitude', 'Population']);
    expect(points).toMatchObject({
      latitude: { field: 'Latitude' },
      longitude: { field: 'Longitude' },
      size: { field: 'Population' },
    });
  });
});

describe('every type is generated for', () => {
  it('the same types the registry lists', () => {
    const generated: GalleryTypeId[] = TYPES.filter(
      (type) => chartProject(type).chartType === type,
    );
    expect(generated).toEqual(TYPES);
  });
});
