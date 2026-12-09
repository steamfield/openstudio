/**
 * `map.setTooltip` and `map.setKeys` through `applyOperation`: the whole spec each writes, the
 * exact undo label, every refusal with its sentence, and the readings Refine's Readers section
 * shows. Maps are built by the real `chartType.choose` over pasted tables.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { refineProject } from '../../test/fixtures/refine-projects';
import { applied, pastedTable, run, symbolMapOf } from '../../test/fixtures/symbol-map-tables';
import type { StudioProject } from '../project';
import { mapOf } from '../spec-kind';
import { defaultTooltipLine, mapKeys, mapTooltipColumns, mapTooltipFields } from './map-readers';

const CITIES = [
  { City: 'Austin', Region: 'South', Lat: 30.27, Lon: -97.74, Visits: 120 },
  { City: 'Boston', Region: 'Northeast', Lat: 42.36, Lon: -71.06, Visits: 80 },
  { City: 'Denver', Region: 'West', Lat: 39.74, Lon: -104.99, Visits: 64 },
];

function mapIn(project: StudioProject): GeoMapSpec {
  const map = mapOf(project.spec);
  if (!map) throw new Error('Expected a map.');
  return map;
}

/** The symbol map of the cities, sized by Visits, after `calls`. */
function cities(...calls: [string, unknown][]): StudioProject {
  let project = symbolMapOf(pastedTable(CITIES));
  for (const [name, input] of calls)
    project = applied(run(project, name as 'map.setSymbols', input)).project;
  return project;
}

/** `project` changed by `name` with `input`, asserting the label and that nothing else changed. */
function edit(project: StudioProject, name: string, input: unknown, label: string) {
  const result = applied(run(project, name as 'map.setTooltip', input));
  expect(result.label).toBe(label);
  return result.project;
}

/** The refusal sentence for a call that must not apply, asserting the kind of refusal. */
function refusal(
  project: StudioProject,
  name: string,
  input: unknown,
  reason: 'input' | 'refused',
) {
  const result = run(project, name as 'map.setTooltip', input);
  if (result.ok) throw new Error(`${name} applied.`);
  expect(result.reason).toBe(reason);
  return result.message;
}

describe('map.setTooltip', () => {
  it('lists a symbol map’s tooltip columns on its points, in order, and an empty list restores the default', () => {
    const before = cities();
    const shown = edit(
      before,
      'map.setTooltip',
      { fields: ['City', 'Visits', 'Region'] },
      'Show City, Visits and Region in map tooltips',
    );
    const map = mapIn(shown);
    expect(map.points?.tooltip).toEqual([
      { field: 'City', type: 'nominal' },
      { field: 'Visits', type: 'quantitative' },
      { field: 'Region', type: 'nominal' },
    ]);
    expect(map.encoding.tooltip).toBeUndefined();
    const { tooltip: _tooltip, ...points } = map.points ?? { data: [] };
    expect({ ...map, points }).toEqual(mapIn(before));
    expect(mapTooltipFields(map)).toEqual(['City', 'Visits', 'Region']);

    const restored = edit(shown, 'map.setTooltip', { fields: [] }, 'Use the default map tooltip');
    expect(mapIn(restored)).toEqual(mapIn(before));
    expect(mapTooltipFields(mapIn(restored))).toEqual([]);
  });

  it('writes a choropleth’s tooltip on its encoding', () => {
    const before = refineProject('choropleth');
    const after = edit(before, 'map.setTooltip', { fields: ['rate'] }, 'Show rate in map tooltips');
    const map = mapIn(after);
    expect(map.encoding.tooltip).toEqual([{ field: 'rate', type: 'quantitative' }]);
    const { tooltip: _tooltip, ...encoding } = map.encoding;
    expect({ ...map, encoding }).toEqual(mapIn(before));
  });

  it('offers every column but Region id, and refuses Region id, a missing column and a repeat', () => {
    const choropleth = refineProject('choropleth');
    expect(mapTooltipColumns(mapIn(choropleth))).toEqual(['state', 'rate']);
    expect(refusal(choropleth, 'map.setTooltip', { fields: ['Region id'] }, 'refused')).toBe(
      'Region id is written by the match and cannot show in a tooltip. Choose another column.',
    );
    expect(refusal(choropleth, 'map.setTooltip', { fields: ['Rate'] }, 'refused')).toBe(
      'There is no “Rate” column in the map data. Choose one of state, rate.',
    );
    expect(refusal(choropleth, 'map.setTooltip', { fields: ['rate', 'rate'] }, 'input')).toBe(
      '“fields” lists “rate” twice. Name each column once.',
    );
    expect(refusal(choropleth, 'map.setTooltip', { fields: 'rate' }, 'input')).toBe(
      '“fields” must be a list of text.',
    );
  });

  it('refuses a chart that is not a map', () => {
    expect(refusal(refineProject('bar'), 'map.setTooltip', { fields: [] }, 'refused')).toBe(
      'This setting applies to maps, and this chart is a Bar chart. Choose a map type first.',
    );
  });
});

describe('map.setKeys', () => {
  it('hides and shows a symbol map’s size key, which is its only key at one color', () => {
    const before = cities();
    expect(mapKeys(mapIn(before))).toEqual({ size: true });
    const hidden = edit(before, 'map.setKeys', { size: false }, 'Hide the size key');
    expect(mapIn(hidden)).toEqual({ ...mapIn(before), legend: { show: false } });
    expect(mapKeys(mapIn(hidden))).toEqual({ size: false });
    const shown = edit(hidden, 'map.setKeys', { size: true }, 'Show the size key');
    expect(mapIn(shown)).toEqual(mapIn(before));
  });

  it('shows and hides a symbol map’s size and color keys together, and refuses parting them', () => {
    const before = cities(['map.setSymbols', { color: { field: 'Region' } }]);
    expect(mapKeys(mapIn(before))).toEqual({ size: true, color: true });
    expect(refusal(before, 'map.setKeys', { color: false }, 'refused')).toBe(
      'The size key and the color key show and hide together. Turn both on, or both off.',
    );
    const hidden = edit(
      before,
      'map.setKeys',
      { size: false, color: false },
      'Hide the size and color keys',
    );
    expect(mapKeys(mapIn(hidden))).toEqual({ size: false, color: false });
    expect(mapIn(hidden)).toEqual({ ...mapIn(before), legend: { show: false } });
  });

  it('refuses a key the map does not draw, each with its reason', () => {
    const oneSize = cities(['map.setSymbols', { sizeField: null }]);
    expect(mapKeys(mapIn(oneSize))).toEqual({});
    expect(refusal(oneSize, 'map.setKeys', { size: false }, 'refused')).toBe(
      'Symbols are all one size, so there is no size key. Size them by a number column first.',
    );
    expect(refusal(oneSize, 'map.setKeys', { color: true }, 'refused')).toBe(
      'Symbols are all one color, so there is no color key. Color them by a column first.',
    );
    expect(refusal(refineProject('choropleth'), 'map.setKeys', { size: true }, 'refused')).toBe(
      'A choropleth has no size key; its key is the color key. Set the color key instead.',
    );
  });

  it('reads symbols in one fixed color as having no color key and no color column', () => {
    const sized = cities();
    const map = mapIn(sized);
    if (!map.points) throw new Error('Expected points.');
    // A file an agent or a hand edit wrote: OpenChart 9.15 paints every point `{ value }`.
    const fixed = { ...map, points: { ...map.points, color: { value: '#cc0000' } } };
    const project = { ...sized, spec: fixed };
    expect(mapKeys(fixed)).toEqual({ size: true });
    expect(defaultTooltipLine(fixed)).toBe('Default shows City and Visits.');
    expect(refusal(project, 'map.setKeys', { color: false }, 'refused')).toBe(
      'Symbols are all one color, so there is no color key. Color them by a column first.',
    );
    const hidden = edit(project, 'map.setKeys', { size: false }, 'Hide the size key');
    expect(mapIn(hidden)).toEqual({ ...fixed, legend: { show: false } });
  });

  it('hides a choropleth’s legend as its color key, keeping its other legend settings', () => {
    const before = refineProject('choropleth');
    expect(mapKeys(mapIn(before))).toEqual({ color: true });
    const positioned = { ...mapIn(before), legend: { position: 'bottom' as const } };
    const project = { ...before, spec: positioned };
    const hidden = edit(project, 'map.setKeys', { color: false }, 'Hide the legend');
    expect(mapIn(hidden)).toEqual({ ...positioned, legend: { position: 'bottom', show: false } });
    const shown = edit(hidden, 'map.setKeys', { color: true }, 'Show the legend');
    expect(mapIn(shown)).toEqual(positioned);
  });

  it('refuses input with neither key or a key that is not true or false', () => {
    const project = cities();
    expect(refusal(project, 'map.setKeys', {}, 'input')).toBe(
      'Set “size”, “color” or both to true or false.',
    );
    expect(refusal(project, 'map.setKeys', { size: 'yes' }, 'input')).toContain('“size”');
  });
});
