import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import {
  choroplethProject,
  LOADED_SETS,
  STATE_ROWS,
  US_COUNTIES,
  WORLD_COUNTRIES,
} from '../../test/fixtures/map-geographies';
import { moveToGeography } from '../geography/attach';
import { readColorScale } from '../geography/color-scale';
import { needsGeography } from '../geography/reference';
import type { GeographyLookup, GeographyRef } from '../geography/types';
import { newProject, parseProject, type StudioProject, serializeProject } from '../project';
import { mapOf } from '../spec-kind';
import { applyOperation } from './apply';
import type { OperationName, OperationResult } from './types';

const NO_SETS: GeographyLookup = () => undefined;

/** The keys `STATE_ROWS` get from the five-state set: Washington DC and Puerto Rico match nothing. */
const STATE_KEYS = ['01', '06', '13', '48', null, null];

function run(
  project: StudioProject,
  name: OperationName,
  input: unknown,
  geography: GeographyLookup = LOADED_SETS,
): OperationResult {
  return applyOperation(project, { name, input }, { now: () => 0, newId: () => 'id', geography });
}

/** The project and label of an operation that must apply. */
function applied(
  project: StudioProject,
  name: OperationName,
  input: unknown,
  geography?: GeographyLookup,
): { project: StudioProject; label: string } {
  const result = run(project, name, input, geography);
  if (!result.ok) throw new Error(`${name} did not apply: ${result.message}`);
  return result;
}

function regionKeys(project: StudioProject): unknown[] {
  return (project.spec.data as DataRow[]).map((row) => row['Region id']);
}

function scaleOf(project: StudioProject) {
  const map = mapOf(project.spec);
  if (!map) throw new Error('Expected a map.');
  return map.encoding.color?.scale;
}

/** A scale split into its color range and everything else, so the rest can be compared whole. */
function splitRange(scale: ReturnType<typeof scaleOf>) {
  const { range, ...rest } = scale ?? {};
  return { rest, range };
}

/** `project`'s map with `scale` as its color scale, everything else as it was. */
function withScale(project: StudioProject, scale: Record<string, unknown>): GeoMapSpec {
  const map = mapOf(project.spec) as GeoMapSpec;
  const color = map.encoding.color;
  if (!color) throw new Error('Expected a color channel.');
  return { ...map, encoding: { ...map.encoding, color: { ...color, scale } } };
}

function rejectedAs(result: OperationResult, reason: 'refused' | 'input') {
  expect(result).toMatchObject({ ok: false, reason });
}

/** A refusal whose sentence the plan does not fix: it must refuse or reject the input, nothing more. */
function rejected(result: OperationResult) {
  expect(result).toMatchObject({ ok: false, reason: expect.stringMatching(/^(input|refused)$/) });
}

/** The project as a reader's library holds it: saved without boundaries, opened without them. */
function unattached(project: StudioProject): StudioProject {
  const reopened = parseProject(serializeProject(project));
  expect(needsGeography(reopened)).toBe(
    project.geography?.source.kind === 'bundled' ? project.geography.source.id : undefined,
  );
  return reopened;
}

const companyRows: DataRow[] = [
  { Company: 'Acme', Country: 'France', Rate: 3.1 },
  { Company: 'Globex', Country: 'Germany', Rate: 4.2 },
  { Company: 'Initech', Country: 'Atlantis', Rate: 1.5 },
  { Company: 'Umbrella', Country: 'Japan', Rate: 2.2 },
];

describe('map.setGeography', () => {
  it('moves to another loaded set, keeps the value column and scale, picks match columns again and drops assign and ignore', () => {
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
    expect(result).toEqual({
      ok: true,
      label: 'Change the map to World countries',
      project: moveToGeography({ ...before, geography }, WORLD_COUNTRIES),
    });
    if (!result.ok) return;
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
    const rows: DataRow[] = [
      { County: 'Washington County', State: 'Oregon', Rate: 3.1 },
      { County: 'Washington County', State: 'GA', Rate: 2.2 },
      { County: 'Multnomah County', State: 'Oregon', Rate: 5.5 },
    ];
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
    const rows: DataRow[] = [
      { County: 'Washington County', State: 'Oregon', Rate: 3.1 },
      { County: 'Washington County', State: 'Georgia', Rate: 2.2 },
      { County: 'Multnomah County', State: 'OR', Rate: 5.5 },
    ];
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
    const rows: DataRow[] = [{ County: 'Washingtn', State: 'Oregon', Rate: 3.1 }];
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
      rows: [{ County: 'Washington County', State: 'Somewhere', Rate: 1 }],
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

describe('map.setMeasure on a keyed map', () => {
  it('refuses the match column', () => {
    rejectedAs(run(choroplethProject(), 'map.setMeasure', { field: 'State' }), 'refused');
  });

  it('refuses the Region id column', () => {
    rejectedAs(run(choroplethProject(), 'map.setMeasure', { field: 'Region id' }), 'refused');
  });
});

describe('map.setMeasure to another column keeps the kind of color scale', () => {
  /** States with a second number column, Households, running 10 to 60, and a text column. */
  const rows = STATE_ROWS.map((row, position) => ({
    ...row,
    Households: (position + 1) * 10,
    Trend: position % 2 === 0 ? 'up' : 'down',
  }));

  function scaled(input: Record<string, unknown>, scheme = 'blue') {
    return applied(choroplethProject({ rows, scale: { scheme } }), 'map.setColorScale', input)
      .project;
  }

  function measured(project: StudioProject, field: string) {
    const result = applied(project, 'map.setMeasure', { field });
    expect(result.label).toBe(`Set the map measure to ${field}`);
    return result.project;
  }

  /** The project's spec with `color` as its color channel, everything else as it was. */
  function withColor(project: StudioProject, color: Record<string, unknown>) {
    const map = mapOf(project.spec) as GeoMapSpec;
    return { ...map, encoding: { ...map.encoding, color } };
  }

  // Washington DC and Puerto Rico match no state, so their Households (50 and 60) and Rates (5.5
  // and 6.1) take no part: the scales below run over Households 10 to 40 and Rate 2.9 to 5.4.
  it('keeps a continuous scale and its palette', () => {
    const before = scaled({ mode: 'continuous' });
    expect(measured(before, 'Households').spec).toEqual(
      withColor(before, {
        field: 'Households',
        type: 'quantitative',
        scale: { scheme: 'blue', type: 'linear', domain: [10, 40] },
      }),
    );
  });

  it('cuts equal ranges again from the new column, with the same number of steps', () => {
    const before = scaled({ mode: 'stepped', method: 'equal', classes: 4 });
    const { range } = splitRange(scaleOf(before));
    expect(measured(before, 'Households').spec).toEqual(
      withColor(before, {
        field: 'Households',
        type: 'quantitative',
        scale: { scheme: 'blue', type: 'threshold', domain: [17.5, 25, 32.5], range },
      }),
    );
  });

  it('keeps equal counts and their number, and clears the midpoint', () => {
    const before = scaled(
      { mode: 'stepped', method: 'quantile', classes: 3, midpoint: 4 },
      'redBlue',
    );
    const { range } = splitRange(scaleOf(before));
    expect(measured(before, 'Households').spec).toEqual(
      withColor(before, {
        field: 'Households',
        type: 'quantitative',
        scale: { scheme: 'redBlue', type: 'threshold', domain: [20, 30], range },
      }),
    );
  });

  it('turns custom breaks into equal counts with as many steps', () => {
    const before = scaled({ mode: 'stepped', method: 'custom', breaks: [3, 4, 5] });
    const { range } = splitRange(scaleOf(before));
    expect(measured(before, 'Households').spec).toEqual(
      withColor(before, {
        field: 'Households',
        type: 'quantitative',
        scale: { scheme: 'blue', type: 'threshold', domain: [17.5, 25, 32.5], range },
      }),
    );
  });

  it('colors a text column by category, and back to numbers starts continuous', () => {
    const before = scaled({ mode: 'stepped', method: 'quantile', classes: 5 });
    const text = measured(before, 'Trend');
    expect(text.spec).toEqual(withColor(before, { field: 'Trend', type: 'nominal' }));

    expect(measured(text, 'Rate').spec).toEqual(
      withColor(before, {
        field: 'Rate',
        type: 'quantitative',
        scale: { type: 'linear', domain: [2.9, 5.4] },
      }),
    );
  });

  it('leaves the scale alone when the measure does not change', () => {
    const before = scaled({ mode: 'stepped', method: 'custom', breaks: [3, 4, 5] });
    expect(run(before, 'map.setMeasure', { field: 'Rate' })).toEqual({
      ok: true,
      project: before,
      label: 'Set the map measure to Rate',
    });
  });
});

describe('map.setColorScale', () => {
  const blue = { scheme: 'blue' };

  it('colors in quantile steps and labels the change by its class count', () => {
    const before = choroplethProject({ scale: blue });

    const result = applied(before, 'map.setColorScale', {
      mode: 'stepped',
      method: 'quantile',
      classes: 5,
    });

    expect(result.label).toBe('Color the map in 5 steps with equal counts');
    const { rest, range } = splitRange(scaleOf(result.project));
    // Cut by core from the four states' rates, since two rows with no state hold rates too.
    expect(rest).toEqual({
      type: 'threshold',
      scheme: 'blue',
      domain: [3.26, 3.64, 4.06, 4.68],
    });
    expect(range).toHaveLength(5);
    expect(result.project.spec.data).toEqual(before.spec.data);
  });

  it('colors in equal ranges cut at breaks between the lowest and highest value, one color per class', () => {
    const result = applied(choroplethProject({ scale: blue }), 'map.setColorScale', {
      mode: 'stepped',
      method: 'equal',
      classes: 4,
    });

    expect(result.label).toBe('Color the map in 4 steps with equal ranges');
    const { rest, range } = splitRange(scaleOf(result.project));
    // Rate runs from 2.9 to 5.4 over the states the map colors, so each range is 0.625 wide.
    expect(rest).toEqual({ type: 'threshold', scheme: 'blue', domain: [3.525, 4.15, 4.775] });
    expect(range).toHaveLength(4);
  });

  it('refuses a midpoint on equal ranges, which are breaks OpenChart draws without one', () => {
    expect(
      run(choroplethProject({ scale: { scheme: 'redBlue' } }), 'map.setColorScale', {
        mode: 'stepped',
        method: 'equal',
        classes: 4,
        midpoint: 4,
      }),
    ).toEqual({
      ok: false,
      reason: 'input',
      message: '“midpoint” applies only to continuous scales and equal-count steps.',
    });
  });

  it('colors in steps between custom breaks, and a later equal scale drops them', () => {
    const custom = applied(choroplethProject({ scale: blue }), 'map.setColorScale', {
      mode: 'stepped',
      method: 'custom',
      breaks: [3, 4, 5],
    });
    expect(splitRange(scaleOf(custom.project)).rest).toEqual({
      type: 'threshold',
      scheme: 'blue',
      domain: [3, 4, 5],
    });

    const equal = applied(custom.project, 'map.setColorScale', {
      mode: 'stepped',
      method: 'equal',
      classes: 3,
    });
    expect(splitRange(scaleOf(equal.project)).rest).toEqual({
      type: 'threshold',
      scheme: 'blue',
      domain: [3.73333333333, 4.56666666667],
    });
    expect(readColorScale(mapOf(equal.project.spec) as GeoMapSpec)).toEqual({
      mode: 'stepped',
      method: 'equal',
      classes: 3,
    });
  });

  it('goes back to a continuous gradient without the classes of the stepped scale before it', () => {
    const stepped = applied(choroplethProject({ scale: blue }), 'map.setColorScale', {
      mode: 'stepped',
      method: 'quantile',
      classes: 5,
    });

    const result = applied(stepped.project, 'map.setColorScale', { mode: 'continuous' });

    expect(scaleOf(result.project)).toEqual({ type: 'linear', scheme: 'blue', domain: [2.9, 5.4] });
    expect(readColorScale(mapOf(result.project.spec) as GeoMapSpec)).toEqual({
      mode: 'continuous',
    });
  });

  it('centers a diverging palette on a midpoint, and clearing the midpoint removes it', () => {
    const before = choroplethProject({ scale: { scheme: 'redBlue' } });

    const centered = applied(before, 'map.setColorScale', { mode: 'continuous', midpoint: 4 });
    expect(scaleOf(centered.project)).toEqual({
      type: 'linear',
      scheme: 'redBlue',
      domain: [2.9, 5.4],
      domainMid: 4,
    });

    const cleared = applied(centered.project, 'map.setColorScale', { mode: 'continuous' });
    expect(scaleOf(cleared.project)).toEqual({
      type: 'linear',
      scheme: 'redBlue',
      domain: [2.9, 5.4],
    });
  });

  it('refuses a measure that is text with the sentence that asks for a numeric one', () => {
    const rows = STATE_ROWS.map((row, position) => ({
      ...row,
      Trend: position % 2 === 0 ? 'up' : 'down',
    }));
    const text = applied(choroplethProject({ rows }), 'map.setMeasure', { field: 'Trend' });
    expect(mapOf(text.project.spec)?.encoding.color?.type).toBe('nominal');

    expect(
      run(text.project, 'map.setColorScale', { mode: 'stepped', method: 'equal', classes: 5 }),
    ).toEqual({
      ok: false,
      reason: 'refused',
      message:
        'Trend is not a column of numbers, so it has no color scale. Choose a numeric measure first.',
    });
  });

  it('refuses class counts outside 2 to 9 and counts that are not whole numbers', () => {
    for (const classes of [1, 10, 4.5]) {
      rejected(
        run(choroplethProject(), 'map.setColorScale', {
          mode: 'stepped',
          method: 'equal',
          classes,
        }),
      );
    }
    for (const classes of [2, 9]) {
      expect(
        run(choroplethProject(), 'map.setColorScale', {
          mode: 'stepped',
          method: 'equal',
          classes,
        }),
      ).toMatchObject({ ok: true });
    }
  });

  it('refuses breaks that are not strictly ascending, or a single break', () => {
    for (const [breaks, pair] of [
      [[5, 4, 3], 'The break 4 comes after 5.'],
      [[3, 4, 4], 'The break 4 comes after 4.'],
      [[3, 5, 4], 'The break 4 comes after 5.'],
    ] as const) {
      expect(
        run(choroplethProject(), 'map.setColorScale', {
          mode: 'stepped',
          method: 'custom',
          breaks,
        }),
      ).toEqual({
        ok: false,
        reason: 'refused',
        message: `${pair} Put the breaks in ascending order.`,
      });
    }
    rejected(
      run(choroplethProject(), 'map.setColorScale', {
        mode: 'stepped',
        method: 'custom',
        breaks: [4],
      }),
    );
  });

  it('refuses a midpoint on a sequential palette and on custom breaks', () => {
    rejected(
      run(choroplethProject({ scale: blue }), 'map.setColorScale', {
        mode: 'continuous',
        midpoint: 4,
      }),
    );
    rejected(
      run(choroplethProject({ scale: { scheme: 'redBlue' } }), 'map.setColorScale', {
        mode: 'stepped',
        method: 'custom',
        breaks: [3, 4, 5],
        midpoint: 4,
      }),
    );
  });

  it('keeps its class count when the palette changes afterwards', () => {
    const stepped = applied(choroplethProject({ scale: blue }), 'map.setColorScale', {
      mode: 'stepped',
      method: 'quantile',
      classes: 5,
    });

    const recolored = applied(stepped.project, 'map.setPalette', { scheme: 'green' });

    expect(scaleOf(recolored.project)?.scheme).toBe('green');
    expect(readColorScale(mapOf(recolored.project.spec) as GeoMapSpec)).toEqual({
      mode: 'stepped',
      method: 'quantile',
      classes: 5,
    });
  });
});

describe('map operations on a map whose boundaries are not loaded', () => {
  const closed = unattached(choroplethProject({ scale: { scheme: 'blue' } }));

  it('matches on other columns without the set, leaving every key null', () => {
    const result = run(closed, 'map.setMatchColumns', { columns: ['Rate'] }, NO_SETS);

    expect(result).toMatchObject({ ok: true, label: 'Match map places by Rate' });
    if (!result.ok) return;
    expect(result.project.geography?.match).toEqual({ columns: ['Rate'] });
    expect(needsGeography(result.project)).toBe('us-states');
    expect(regionKeys(result.project)).toEqual([null, null, null, null, null, null]);
  });

  it('ignores places and sets the color scale', () => {
    const ignored = run(closed, 'map.ignorePlace', { places: ['Texas'], ignored: true }, NO_SETS);
    expect(ignored).toMatchObject({ ok: true, label: 'Leave “Texas” off the map' });
    if (!ignored.ok) return;
    expect(ignored.project.geography?.match).toEqual({ columns: ['State'], ignore: ['Texas'] });

    const scaled = run(
      ignored.project,
      'map.setColorScale',
      { mode: 'stepped', method: 'quantile', classes: 6 },
      NO_SETS,
    );
    expect(scaled).toMatchObject({ ok: true, label: 'Color the map in 6 steps with equal counts' });
    if (!scaled.ok) return;
    expect(splitRange(scaleOf(scaled.project)).range).toHaveLength(6);
    expect(needsGeography(scaled.project)).toBe('us-states');
  });
});

describe('map operations on a chart', () => {
  const chart = newProject({
    mark: 'bar',
    data: [{ Place: 'a', Value: 1 }],
    encoding: {
      x: { field: 'Place', type: 'nominal' },
      y: { field: 'Value', type: 'quantitative' },
    },
  });
  const calls: [OperationName, unknown][] = [
    ['map.setGeography', { id: 'us-states' }],
    ['map.setMatchColumns', { columns: ['Place'] }],
    ['map.assignRegion', { place: 'a', featureId: '01' }],
    ['map.ignorePlace', { places: ['a'], ignored: true }],
    ['map.setColorScale', { mode: 'continuous' }],
  ];

  it.each(calls)('%s refuses', (name, input) => {
    rejectedAs(run(chart, name, input), 'refused');
  });
});
