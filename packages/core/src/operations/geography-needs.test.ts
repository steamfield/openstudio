/**
 * `geographyNeededBy` names the bundled set a call reads, including calls that use it only
 * to validate a choice. Calls that need boundaries refuse until their set is loaded.
 */

import { describe, expect, it } from 'vitest';
import { LOADED_SETS, STATE_ROWS, US_STATES } from '../../test/fixtures/map-geographies';
import { chartProject, pastedProject } from '../../test/generate/charts';
import { dataTable } from '../../test/generate/tables-custom';
import { rankingTable } from '../../test/generate/tables-series';
import { attachGeography } from '../geography/attach';
import type { BundledGeographyId, GeographyLookup } from '../geography/types';
import { parseProject, type StudioProject, serializeProject } from '../project';
import { applyOperation } from './apply';
import { geographyNeededBy } from './geography-needs';
import type { OperationCall } from './types';

const sourceTable = rankingTable({
  entityNames: STATE_ROWS.map((row) => String(row.State)),
  order: 'unsorted',
});
const table = pastedProject(sourceTable);
/** A US states map as a saved file gives it back, its boundaries not attached. */
const waitingMap = parseProject(
  serializeProject(chartProject('choropleth', { table: sourceTable, refine: 0 })),
);

// These cities pin the two states available in LOADED_SETS; citiesTable cannot pin cities.
const cities = pastedProject(
  dataTable([
    { City: 'Austin', State: 'Texas', Lat: '30.27', Lon: '-97.74', Visits: '120' },
    { City: 'Columbus', State: 'Ohio', Lat: '39.96', Lon: '-83', Visits: '80' },
  ]),
);
const context = { now: () => 0, newId: () => 'id', geography: LOADED_SETS };
const built = applyOperation(
  cities,
  { name: 'chartType.choose', input: { type: 'symbolMap', geography: 'us-states' } },
  context,
);
if (!built.ok) throw new Error(built.message);
/** A coordinate symbol map as a saved file gives it back, its boundaries not attached. */
const waitingSymbols = parseProject(serializeProject(built.project));
const toRegions: OperationCall = { name: 'map.setSymbols', input: { place: 'regions' } };

describe('geographyNeededBy', () => {
  it.each<[string, OperationCall, string | undefined]>([
    [
      'choosing a map names its set',
      { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-counties' } },
      'us-counties',
    ],
    [
      'moving the map names the new set',
      { name: 'map.setGeography', input: { id: 'europe-countries' } },
      'europe-countries',
    ],
    [
      'assigning a region reads the map own set',
      { name: 'map.assignRegion', input: { place: 'Puerto Rico', featureId: '72' } },
      'us-states',
    ],
    [
      'changing the place columns reads how many parts the map own set keys on',
      { name: 'map.setMatchColumns', input: { columns: ['State'] } },
      'us-states',
    ],
    [
      'choosing the same map again changes nothing',
      { name: 'chartType.choose', input: { type: 'choropleth' } },
      undefined,
    ],
    [
      'choosing the same map on its own set changes nothing',
      { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-states' } },
      undefined,
    ],
    [
      'choosing a bar chart needs no set',
      { name: 'chartType.choose', input: { type: 'bar' } },
      undefined,
    ],
    [
      'a set id this version lacks is left for the operation to refuse',
      { name: 'map.setGeography', input: { id: 'atlantis' } },
      undefined,
    ],
    [
      'renaming needs no set',
      { name: 'document.rename', input: { title: 'us-states' } },
      undefined,
    ],
    [
      'leaving a place off the map needs no set',
      { name: 'map.ignorePlace', input: { places: ['Puerto Rico'], ignored: true } },
      undefined,
    ],
    [
      'a color scale needs no set',
      { name: 'map.setColorScale', input: { mode: 'continuous' } },
      undefined,
    ],
  ])('on a waiting map, %s', (_case, call, needed) => {
    expect(geographyNeededBy(waitingMap, call)).toBe(needed);
  });

  it('on a table, choosing a map with no set named needs none, so the operation asks for one', () => {
    expect(
      geographyNeededBy(table, { name: 'chartType.choose', input: { type: 'choropleth' } }),
    ).toBeUndefined();
    expect(geographyNeededBy(table, { name: 'map.assignRegion', input: {} })).toBeUndefined();
  });

  it('every call it lets through applies on a waiting map with no set loaded', () => {
    const calls: OperationCall[] = [
      { name: 'document.rename', input: { title: 'Rates' } },
      { name: 'map.ignorePlace', input: { places: ['Puerto Rico'], ignored: true } },
      { name: 'map.setColorScale', input: { mode: 'continuous' } },
      { name: 'chartType.choose', input: { type: 'bar' } },
    ];
    const results = calls.map((call) => {
      expect(geographyNeededBy(waitingMap, call)).toBeUndefined();
      return applyOperation(waitingMap, call, { now: () => 0, newId: () => 'id' }).ok;
    });
    expect(results).toEqual([true, true, true, true]);
  });

  it.each<[OperationCall, BundledGeographyId, boolean, StudioProject?]>([
    [{ name: 'map.setGeography', input: { id: 'world-countries' } }, 'world-countries', false],
    [
      { name: 'map.assignRegion', input: { place: 'Puerto Rico', featureId: '48' } },
      'us-states',
      false,
    ],
    [{ name: 'map.setMatchColumns', input: { columns: ['State'] } }, 'us-states', true],
    [
      { name: 'chartType.choose', input: { type: 'choropleth', geography: 'world-countries' } },
      'world-countries',
      false,
    ],
    [
      { name: 'chartType.choose', input: { type: 'symbolMap', geography: 'world-countries' } },
      'world-countries',
      false,
    ],
    [toRegions, 'us-states', false, waitingSymbols],
  ])(
    'every call it names a set for applies with that set: %j',
    (call, needed, runsWithout, project = waitingMap) => {
      expect(geographyNeededBy(project, call)).toBe(needed);
      const context = { now: () => 0, newId: () => 'id' };
      const without = applyOperation(project, call, context);
      const attached = attachGeography(project, US_STATES);
      const expected = applyOperation(attached, call, { ...context, geography: LOADED_SETS });
      expect(expected.ok).toBe(true);
      if (runsWithout)
        expect(without).toEqual({
          ok: true,
          project: waitingMap,
          label: 'Match map places by State',
        });
      else
        expect(without).toEqual({
          ok: false,
          reason: 'refused',
          message: `The ${needed === 'us-states' ? 'US states' : 'World countries'} boundaries are not loaded, so this change cannot run. Try again.`,
        });
      const loaded: GeographyLookup = (wanted) =>
        wanted === needed ? LOADED_SETS(wanted) : undefined;
      expect(applyOperation(attached, call, { ...context, geography: loaded })).toEqual(expected);
    },
  );
});

describe('geographyNeededBy on a symbol map', () => {
  it.each<[string, StudioProject, OperationCall, string | undefined]>([
    [
      'choosing a symbol map names its set',
      cities,
      { name: 'chartType.choose', input: { type: 'symbolMap', geography: 'us-counties' } },
      'us-counties',
    ],
    ['moving symbols onto regions reads the map own set', waitingSymbols, toRegions, 'us-states'],
    [
      'moving symbols to coordinates needs no set',
      waitingSymbols,
      { name: 'map.setSymbols', input: { place: 'coordinates' } },
      undefined,
    ],
    [
      'changing how symbols look needs no set',
      waitingSymbols,
      { name: 'map.setSymbols', input: { shape: 'square', opacity: 0.5 } },
      undefined,
    ],
  ])('%s', (_case, project, call, needed) => {
    expect(geographyNeededBy(project, call)).toBe(needed);
  });

  it('moving symbols onto regions is refused without the set and applies with it', () => {
    const without = applyOperation(waitingSymbols, toRegions, { now: () => 0, newId: () => 'id' });
    expect(without).toEqual({
      ok: false,
      reason: 'refused',
      message: 'The US states boundaries are not loaded, so this change cannot run. Try again.',
    });
    const withSet = applyOperation(waitingSymbols, toRegions, context);
    expect(withSet.ok && withSet.project.geography).toEqual({
      source: { kind: 'bundled', id: 'us-states' },
      match: { columns: ['State'] },
    });
  });

  it('a symbol map already on regions moves there again without any set', () => {
    const onRegions = applyOperation(waitingSymbols, toRegions, context);
    if (!onRegions.ok) throw new Error(onRegions.message);
    expect(geographyNeededBy(onRegions.project, toRegions)).toBeUndefined();
    expect(
      applyOperation(onRegions.project, toRegions, { now: () => 0, newId: () => 'id' }),
    ).toEqual({ ok: true, project: onRegions.project, label: 'Place symbols on regions' });
  });
});
