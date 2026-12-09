/**
 * `geographyNeededBy`: a call needs a set only when its operation cannot run without it, and
 * every operation that reads `context.geography` is one of those.
 */
import { csvFormat } from 'd3-dsv';
import { describe, expect, it } from 'vitest';
import { choroplethProject, LOADED_SETS, STATE_ROWS } from '../../test/fixtures/map-geographies';
import { newChartFromText } from '../new-chart';
import { parseProject, serializeProject } from '../project';
import { applyOperation } from './apply';
import { geographyNeededBy } from './geography-needs';
import type { OperationCall } from './types';

const table = newChartFromText(csvFormat(STATE_ROWS));
/** A US states map as a saved file gives it back, its boundaries not attached. */
const waitingMap = parseProject(serializeProject(choroplethProject()));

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

  it('every call it names a set for is refused without that set and applies with it', () => {
    const calls: OperationCall[] = [
      { name: 'map.setGeography', input: { id: 'world-countries' } },
      { name: 'map.assignRegion', input: { place: 'Puerto Rico', featureId: '48' } },
      { name: 'chartType.choose', input: { type: 'choropleth', geography: 'world-countries' } },
    ];
    const outcomes = calls.map((call) => {
      const without = applyOperation(waitingMap, call, { now: () => 0, newId: () => 'id' });
      const id = geographyNeededBy(waitingMap, call);
      const loaded = (wanted: string) => (wanted === id ? LOADED_SETS(id) : undefined);
      const attachedFirst = applyOperation(choroplethProject(), call, {
        now: () => 0,
        newId: () => 'id',
        geography: loaded,
      });
      return [without.ok, attachedFirst.ok];
    });
    expect(outcomes).toEqual([
      [false, true],
      [false, true],
      [false, true],
    ]);
  });
});
