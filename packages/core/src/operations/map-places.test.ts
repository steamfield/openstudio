/** Map operations on geography and places: set geography, match columns, assign and ignore regions. */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import {
  choroplethProject,
  STATE_ROWS,
  US_COUNTIES,
  WORLD_COUNTRIES,
} from '../../test/fixtures/map-geographies';
import { dataTable } from '../../test/generate/tables-custom';
import { importDelimited } from '../document';
import type { GeographyRef } from '../geography/types';
import type { StudioProject } from '../project';
import { mapOf } from '../spec-kind';
import { applied, NO_SETS, regionKeys, rejectedAs, run, unattached } from './map.test-support';

/** The keys `STATE_ROWS` get from the five-state set: Washington DC and Puerto Rico match nothing. */
const STATE_KEYS = ['01', '06', '13', '48', null, null];

/** `project`'s map with `scale` as its color scale, everything else as it was. */
function withScale(project: StudioProject, scale: Record<string, unknown>): GeoMapSpec {
  const map = mapOf(project.spec) as GeoMapSpec;
  const color = map.encoding.color;
  if (!color) throw new Error('Expected a color channel.');
  return { ...map, encoding: { ...map.encoding, color: { ...color, scale } } };
}

const companyRows: DataRow[] = dataTable([
  { Company: 'Acme', Country: 'France', Rate: 3.1 },
  { Company: 'Globex', Country: 'Germany', Rate: 4.2 },
  { Company: 'Initech', Country: 'Atlantis', Rate: 1.5 },
  { Company: 'Umbrella', Country: 'Japan', Rate: 2.2 },
]).rows;

describe('map.setGeography', () => {
  it('keeps two hand matches and a place left off after a refresh', () => {
    const start = choroplethProject({ rows: companyRows, match: { columns: ['Company'] } });
    const first = applied(start, 'map.assignRegion', { place: 'Acme', featureId: '01' });
    const both = applied(first.project, 'map.assignRegion', { place: 'Globex', featureId: '06' });
    const fixed = applied(both.project, 'map.ignorePlace', { places: ['Initech'], ignored: true });
    const world = applied(fixed.project, 'map.setGeography', { id: 'world-countries' });
    const back = applied(unattached(world.project), 'map.setGeography', { id: 'us-states' });
    expect(regionKeys(back.project)).toEqual(['01', '06', null, null]);
    const imported = importDelimited(
      'Company,Country,Rate\nGlobex,Germany,15\nInitech,Atlantis,31\nAcme,France,27',
    );
    const replaced = applied(unattached(back.project), 'data.replaceData', {
      imported,
      mapping: { Company: 'Company', Country: 'Country', Rate: 'Rate' },
    });
    expect(replaced.label).toBe('Replace data');
    expect(replaced.project.geography?.match).toEqual({
      columns: ['Company'],
      assign: { Acme: '01', Globex: '06' },
      ignore: ['Initech'],
    });
    const drawing = applied(replaced.project, 'map.setGeography', { id: 'us-states' });
    expect(regionKeys(drawing.project)).toEqual(['06', null, '01']);
    expect(drawing.project.spec.data.map((row) => row.Rate)).toEqual([15, 31, 27]);
  });

  it('keeps the measure and restores matches when the author returns to the same set', () => {
    const before = choroplethProject({
      rows: companyRows,
      match: { columns: ['Company'], assign: { Acme: '01' }, ignore: ['Globex'] },
      scale: { type: 'quantize', scheme: 'green' },
    });
    expect(regionKeys(before)).toEqual(['01', null, null, null]);

    const result = run(before, 'map.setGeography', { id: 'world-countries' });

    const geography: GeographyRef = {
      source: { kind: 'bundled', id: 'world-countries' },
      match: { columns: ['Country'] },
    };
    if (!result.ok) throw Error(result.message);
    const restored = applied(unattached(result.project), 'map.setGeography', { id: 'us-states' });
    expect(restored.label).toBe('Change the map to US states');
    expect(restored.project.geography).toEqual(before.geography);
    expect(regionKeys(restored.project)).toEqual(['01', null, null, null]);
    expect(result.label).toBe('Change the map to World countries');
    expect(result.notice).toBeUndefined();
    expect(result.project.geography).toEqual(geography);
    expect(mapOf(result.project.spec)?.geo).toEqual(WORLD_COUNTRIES.geo);
    expect(regionKeys(result.project)).toEqual(['250', '276', null, '392']);
    expect(result.project.spec.data).toEqual([
      { Company: 'Acme', Country: 'France', Rate: 3.1, 'Region id': '250' },
      { Company: 'Globex', Country: 'Germany', Rate: 4.2, 'Region id': '276' },
      { Company: 'Initech', Country: 'Atlantis', Rate: 1.5, 'Region id': null },
      { Company: 'Umbrella', Country: 'Japan', Rate: 2.2, 'Region id': '392' },
    ]);
    // The scale keeps its kind and palette; its ends follow the countries the map now colors.
    expect(mapOf(result.project.spec)?.encoding).toEqual(
      withScale(before, { type: 'quantize', scheme: 'green', domain: [2.2, 4.2] }).encoding,
    );
    expect(result.project.geography).toEqual(geography);
    // The US projection belongs to the old set and does not survive the move.
    expect(mapOf(result.project.spec)?.geo.projection).toBe('equalEarth');
  });

  it('matches counties by their name and state when it moves to a set with two key parts', () => {
    const rows: DataRow[] = dataTable([
      { County: 'Washington County', State: 'Oregon', Rate: 3.1 },
      { County: 'Washington County', State: 'GA', Rate: 2.2 },
      { County: 'Multnomah County', State: 'Oregon', Rate: 5.5 },
    ]).rows;
    const before = choroplethProject({ rows, match: { columns: ['State'] } });

    const result = applied(before, 'map.setGeography', { id: 'us-counties' });

    expect(result.project.geography).toEqual({
      source: { kind: 'bundled', id: 'us-counties' },
      match: { columns: ['County', 'State'] },
    });
    expect(regionKeys(result.project)).toEqual(['41067', '13303', '41051']);
  });

  it('gives keys to rows that matched nothing under the old set when the new set fits them', () => {
    const before = choroplethProject({ set: WORLD_COUNTRIES });
    expect(regionKeys(before)).toEqual([null, null, null, null, null, null]);

    const result = applied(before, 'map.setGeography', { id: 'us-states' });

    expect(result.label).toBe('Change the map to US states');
    expect(regionKeys(result.project)).toEqual(STATE_KEYS);
    expect(result.project.geography).toEqual({
      source: { kind: 'bundled', id: 'us-states' },
      match: { columns: ['State'] },
    });
  });

  it('refuses a set the context has not loaded, naming the boundaries', () => {
    const before = choroplethProject({ set: WORLD_COUNTRIES });
    expect(run(before, 'map.setGeography', { id: 'us-states' }, NO_SETS)).toEqual({
      ok: false,
      reason: 'refused',
      message: 'The US states boundaries are not loaded, so this change cannot run. Try again.',
    });
  });

  it('refuses on a map whose own boundaries are not loaded', () => {
    expect(
      run(unattached(choroplethProject()), 'map.setGeography', { id: 'world-countries' }, NO_SETS),
    ).toEqual({
      ok: false,
      reason: 'refused',
      message:
        'The World countries boundaries are not loaded, so this change cannot run. Try again.',
    });
  });

  it('rejects an id that is not a bundled geography, naming the field, the ids and the value', () => {
    expect(run(choroplethProject(), 'map.setGeography', { id: 'atlantis' })).toEqual({
      ok: false,
      reason: 'input',
      message:
        '“id” must be one of world-countries, us-states, us-counties, europe-countries; received "atlantis".',
    });
  });

  it('says the id is missing when the input has none', () => {
    expect(run(choroplethProject(), 'map.setGeography', {})).toEqual({
      ok: false,
      reason: 'input',
      message:
        '“id” is missing. It must be one of world-countries, us-states, us-counties, europe-countries.',
    });
  });

  it('cuts a long received value to 40 characters', () => {
    expect(run(choroplethProject(), 'map.setGeography', { id: 'x'.repeat(60) })).toEqual({
      ok: false,
      reason: 'input',
      message: `“id” must be one of world-countries, us-states, us-counties, europe-countries; received "${'x'.repeat(39)}….`,
    });
  });
});

describe('map.setMatchColumns', () => {
  it('re-keys the rows: a key "48" under State is null under a column of numbers, and comes back', () => {
    const before = choroplethProject();
    expect(regionKeys(before)).toEqual(STATE_KEYS);

    const moved = run(before, 'map.setMatchColumns', { columns: ['Rate'] });
    expect(moved).toEqual({
      ok: true,
      label: 'Match map places by Rate',
      project: {
        ...before,
        geography: {
          source: { kind: 'bundled', id: 'us-states' },
          match: { columns: ['Rate'] },
        },
        // With no state matched no row is colored, so the scale has no ends of its own.
        spec: {
          ...withScale(before, {}),
          data: STATE_ROWS.map((row) => ({ ...row, 'Region id': null })),
        },
      },
    });
    if (!moved.ok) return;

    const back = run(moved.project, 'map.setMatchColumns', { columns: ['State'] });
    expect(back).toEqual({ ok: true, label: 'Match map places by State', project: before });
  });

  it('matches a county by its name and state when the set has two key parts', () => {
    const rows: DataRow[] = dataTable([
      { County: 'Washington County', State: 'Oregon', Rate: 3.1 },
      { County: 'Washington County', State: 'Georgia', Rate: 2.2 },
      { County: 'Multnomah County', State: 'OR', Rate: 5.5 },
    ]).rows;
    const before = choroplethProject({ set: US_COUNTIES, rows, match: { columns: ['County'] } });
    expect(regionKeys(before)).toEqual([null, null, '41051']);

    const result = applied(before, 'map.setMatchColumns', { columns: ['County', 'State'] });

    expect(result.project.geography?.match).toEqual({ columns: ['County', 'State'] });
    expect(regionKeys(result.project)).toEqual(['41067', '13303', '41051']);
  });

  it('refuses two columns on a set with one key part', () => {
    rejectedAs(
      run(choroplethProject(), 'map.setMatchColumns', { columns: ['State', 'Rate'] }),
      'refused',
    );
  });

  it('refuses a column that is not in the data', () => {
    rejectedAs(
      run(choroplethProject(), 'map.setMatchColumns', { columns: ['Nowhere'] }),
      'refused',
    );
  });

  it('rejects columns that are not a list of names, naming the field', () => {
    expect(run(choroplethProject(), 'map.setMatchColumns', { columns: 'State' })).toEqual({
      ok: false,
      reason: 'input',
      message: '“columns” must be a list of text.',
    });
  });
});

describe('map.assignRegion', () => {
  it('keys a place that matched nothing to the chosen region', () => {
    const before = choroplethProject();

    const result = run(before, 'map.assignRegion', { place: 'Washington DC', featureId: '11' });

    expect(result).toEqual({
      ok: true,
      label: 'Match “Washington DC” to District of Columbia',
      project: {
        ...before,
        geography: {
          source: { kind: 'bundled', id: 'us-states' },
          match: { columns: ['State'], assign: { 'Washington DC': '11' } },
        },
        // Washington DC's 5.5 now takes part in the scale; Puerto Rico's 6.1 still does not.
        spec: {
          ...withScale(before, { domain: [2.9, 5.5] }),
          data: STATE_ROWS.map((row, position) => ({
            ...row,
            'Region id': ['01', '06', '13', '48', '11', null][position],
          })),
        },
      },
    });
  });

  it('wins over a place that would have matched on its own', () => {
    const result = applied(choroplethProject(), 'map.assignRegion', {
      place: 'Texas',
      featureId: '06',
    });

    expect(regionKeys(result.project)).toEqual(['01', '06', '13', '06', null, null]);
    expect(result.project.geography?.match).toEqual({
      columns: ['State'],
      assign: { Texas: '06' },
    });
  });

  it('accepts a place the rows do not hold, leaving every key as it was', () => {
    const before = choroplethProject();

    const result = applied(before, 'map.assignRegion', { place: 'Atlantis', featureId: '11' });

    expect(result.project.geography?.match).toEqual({
      columns: ['State'],
      assign: { Atlantis: '11' },
    });
    expect(result.project.spec.data).toEqual(before.spec.data);
  });

  it('takes a region by the name or code only it answers to, and labels the step with its name', () => {
    for (const written of ['California', 'CA', 'calif.']) {
      const result = applied(choroplethProject(), 'map.assignRegion', {
        place: 'Washington DC',
        featureId: written,
      });
      expect(result.label).toBe('Match “Washington DC” to California');
      expect(result.project.geography?.match).toEqual({
        columns: ['State'],
        assign: { 'Washington DC': '06' },
      });
      expect(regionKeys(result.project)).toEqual(['01', '06', '13', '48', '06', null]);
    }
  });

  it('takes a county by its name and state, and refuses a bare name two counties share, listing both with their ids', () => {
    const rows: DataRow[] = dataTable([{ County: 'Washingtn', State: 'Oregon', Rate: 3.1 }]).rows;
    const project = choroplethProject({
      set: US_COUNTIES,
      rows,
      match: { columns: ['County', 'State'] },
    });

    const result = applied(project, 'map.assignRegion', {
      place: 'Washingtn, Oregon',
      featureId: 'Washington County, OR',
    });
    expect(result.project.geography?.match?.assign).toEqual({ 'Washingtn, Oregon': '41067' });

    expect(
      run(project, 'map.assignRegion', {
        place: 'Washingtn, Oregon',
        featureId: 'Washington County',
      }),
    ).toEqual({
      ok: false,
      reason: 'refused',
      message:
        '2 regions answer to “Washington County”: Washington County (13303) or Washington County (41067). Use one of their ids.',
    });
  });

  it('refuses a region the geography does not have, naming the set and the region it likely meant, else its first', () => {
    expect(
      run(choroplethProject(), 'map.assignRegion', { place: 'Washington DC', featureId: '99' }),
    ).toEqual({
      ok: false,
      reason: 'refused',
      message:
        'US states has no region “99”. Use a region id or name from this geography, for example "Alabama" or "01".',
    });
    expect(
      run(choroplethProject({ set: WORLD_COUNTRIES }), 'map.assignRegion', {
        place: 'Narnia',
        featureId: 'Narnia',
      }),
    ).toEqual({
      ok: false,
      reason: 'refused',
      message:
        'World countries has no region “Narnia”. Use a region id or name from this geography, for example "Brazil" or "076".',
    });
    expect(
      run(choroplethProject(), 'map.assignRegion', { place: 'Washington DC', featureId: 'Texs' }),
    ).toEqual({
      ok: false,
      reason: 'refused',
      message:
        'US states has no region “Texs”. Use a region id or name from this geography, for example "Texas" or "48".',
    });
  });

  it('refuses while the map boundaries are not loaded', () => {
    expect(
      run(
        unattached(choroplethProject()),
        'map.assignRegion',
        { place: 'Washington DC', featureId: '11' },
        NO_SETS,
      ),
    ).toEqual({
      ok: false,
      reason: 'refused',
      message: 'The US states boundaries are not loaded, so this change cannot run. Try again.',
    });
  });
});

describe('map.assignRegion with display names', () => {
  /** `US_COUNTIES` with Census display names, as `enrich` writes them for the bundled counties. */
  function countiesWithDisplayNames(): typeof US_COUNTIES {
    const set = structuredClone(US_COUNTIES);
    const features = set.geo.features as {
      objects: { counties: { geometries: { id: string; properties: { displayName?: string } }[] } };
    };
    for (const geometry of features.objects.counties.geometries)
      geometry.properties.displayName = `${geometry.id === '13303' ? 'Georgia' : 'Oregon'} test county`;
    return set;
  }

  it('names the region by its display name in the undo label', () => {
    const set = countiesWithDisplayNames();
    const project = choroplethProject({
      set,
      rows: dataTable([{ County: 'Washington County', State: 'Somewhere', Rate: 1 }]).rows,
      match: { columns: ['County', 'State'] },
    });

    const result = run(
      project,
      'map.assignRegion',
      { place: 'Washington County, Somewhere', featureId: '13303' },
      (id) => (id === set.id ? set : undefined),
    );

    expect(result).toMatchObject({
      ok: true,
      label: 'Match “Washington County, Somewhere” to Georgia test county',
    });
  });
});

describe('map.ignorePlace', () => {
  it('leaves one place off the map and names it in the label', () => {
    const before = choroplethProject();

    const result = run(before, 'map.ignorePlace', { places: ['Puerto Rico'], ignored: true });

    expect(result).toEqual({
      ok: true,
      label: 'Leave “Puerto Rico” off the map',
      project: {
        ...before,
        geography: {
          source: { kind: 'bundled', id: 'us-states' },
          match: { columns: ['State'], ignore: ['Puerto Rico'] },
        },
      },
    });
  });

  it('takes a list of places and counts them in the label', () => {
    const places = Array.from({ length: 46 }, (_, number) => `Place ${number + 1}`);

    const result = applied(choroplethProject(), 'map.ignorePlace', { places, ignored: true });

    expect(result.label).toBe('Leave 46 places off the map');
    expect(result.project.geography?.match).toEqual({ columns: ['State'], ignore: places });
  });

  it('clears the key of a matched place, and un-ignoring restores it', () => {
    const before = choroplethProject();
    const ignoredTexas = applied(before, 'map.ignorePlace', { places: ['Texas'], ignored: true });
    expect(regionKeys(ignoredTexas.project)).toEqual(['01', '06', '13', null, null, null]);

    const restored = applied(ignoredTexas.project, 'map.ignorePlace', {
      places: ['Texas'],
      ignored: false,
    });

    expect(regionKeys(restored.project)).toEqual(STATE_KEYS);
    expect(restored.project.spec.data).toEqual(before.spec.data);
    expect(restored.project.geography?.match?.ignore ?? []).toEqual([]);
  });

  it('lists a place once however often it is ignored', () => {
    const once = applied(choroplethProject(), 'map.ignorePlace', {
      places: ['Texas'],
      ignored: true,
    });
    const twice = applied(once.project, 'map.ignorePlace', {
      places: ['Texas', 'Alabama'],
      ignored: true,
    });

    expect(twice.project.geography?.match?.ignore).toEqual(['Texas', 'Alabama']);
  });

  it('rejects places that are not a list of text and an ignored flag that is not a boolean', () => {
    const project = choroplethProject();
    expect(run(project, 'map.ignorePlace', { places: 'Texas', ignored: true })).toEqual({
      ok: false,
      reason: 'input',
      message: '“places” must be a list of text.',
    });
    expect(run(project, 'map.ignorePlace', { places: ['Texas'], ignored: 'yes' })).toEqual({
      ok: false,
      reason: 'input',
      message: '“ignored” must be true or false.',
    });
  });
});
