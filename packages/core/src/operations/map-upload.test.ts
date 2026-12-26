/**
 * `map.uploadGeography` and `map.setRegionNames` through `applyOperation`: a table becomes a map
 * on the author's own boundaries in one step, only the region names are kept from the file, the
 * map draws each region in its own row's color, a later upload keeps the hand matches it can, and
 * the region names field can change. The boundaries are written as `readUploadedBoundaries`
 * returns them for the fixture files in `packages/geography/test/fixtures/uploads/`.
 */
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { okResult } from '../../test/fixtures/operation-assertions';
import { mapIn, regionKeysOf } from '../../test/fixtures/symbol-map-tables';
import { dataTable } from '../../test/generate/tables-custom';
import { assistantTools } from '../assistant/tools';
import { embedDocument } from '../embed-document';
import { newChartFromText } from '../new-chart';
import { newProject, parseProject, type StudioProject, serializeProject } from '../project';
import { applyOperation } from './apply';
import type { OperationName, OperationResult } from './types';

type Ring = number[][];

function square(column: number): Ring[] {
  const x = Number((-87.72 + column * 0.04).toFixed(2));
  const east = Number((x + 0.04).toFixed(2));
  return [
    [
      [x, 41.84],
      [east, 41.84],
      [east, 41.92],
      [x, 41.92],
      [x, 41.84],
    ],
  ];
}

const WARDS = ['Riverside', 'Northgate', 'Old Town', 'Eastfield', 'Harbor'];
const COUNCILLORS = ['Ada Okafor', 'Bram Lindqvist', 'Chiara Ruiz', 'Dev Malhotra', 'Esme Tran'];

/** `wards-extra.geojson`: wards with a councillor, a population, an office and a constant city. */
function wardsExtra() {
  return {
    type: 'FeatureCollection',
    features: WARDS.map((name, i) => ({
      type: 'Feature',
      properties: {
        name,
        ward_id: `W0${i + 1}`,
        councillor: COUNCILLORS[i],
        population: 12_040 + i,
        office: { street: `${i + 1} Mill Lane`, phone: `555-010${i + 1}` },
        city: 'Springfield',
      },
      geometry: { type: 'Polygon', coordinates: square(i) },
    })),
  };
}

/** `wards.topojson`: one object of wards with names and codes and no shape ids. */
function wardsTopology() {
  return {
    type: 'Topology',
    objects: {
      wards: {
        type: 'GeometryCollection',
        geometries: WARDS.map((name, i) => ({
          type: 'Polygon',
          arcs: [[i]],
          properties: { name, ward_id: `W0${i + 1}` },
        })),
      },
      outline: { type: 'GeometryCollection', geometries: [{ type: 'Polygon', arcs: [[0]] }] },
    },
    arcs: WARDS.map((_, i) => square(i)[0]),
  };
}

const WARD_TABLE = dataTable([
  { Ward: 'Riverside', Rate: '4.1' },
  { Ward: 'northgate', Rate: '5.2' },
  { Ward: 'Old Town', Rate: '3.3' },
  { Ward: 'EASTFIELD', Rate: '6.4' },
  { Ward: 'Harbour', Rate: '2.5' },
]).csv;

function run(project: StudioProject, name: OperationName, input: unknown): OperationResult {
  return applyOperation(project, { name, input }, { now: () => 0, newId: () => 'id' });
}

/** The shared okResult over this file's `run`, which uses the id 'id'. */
function applied(project: StudioProject, name: OperationName, input: unknown) {
  return okResult(run(project, name, input), name);
}

/** Each drawn region's id and fill, in the order OpenChart lays them out. */
function drawnFills(project: StudioProject): [string, string][] {
  const layout = compileGeoMap(mapIn(project), { width: 640, height: 360 });
  return layout.features.map((feature) => [String(feature.id), String(feature.fill)]);
}

const table = () => newChartFromText(WARD_TABLE);

function uploadedWards(idField = 'ward_id') {
  return applied(table(), 'map.uploadGeography', {
    type: 'choropleth',
    name: 'wards-extra',
    features: wardsExtra(),
    idField,
  });
}

describe('map.uploadGeography on a table', () => {
  it('makes a choropleth on the shapes in one step, keeping only the region names from the file', () => {
    const { project, label } = uploadedWards();
    expect(label).toBe('Change chart type to Choropleth map');
    expect(mapIn(project).geo).toEqual({
      features: {
        type: 'FeatureCollection',
        features: WARDS.map((name, i) => ({
          type: 'Feature',
          id: `W0${i + 1}`,
          properties: { ward_id: `W0${i + 1}`, name },
          geometry: { type: 'Polygon', coordinates: square(i) },
        })),
      },
      idField: 'ward_id',
      projection: 'mercator',
    });
    expect(project.geography).toEqual({
      source: { kind: 'embedded', name: 'wards-extra' },
      match: { columns: ['Ward'] },
    });
    // Rows match on ward_id alone, so names in Ward match nothing until the names field is chosen.
    expect(regionKeysOf(project)).toEqual([null, null, null, null, null]);
  });

  it('saves the shapes in the project and no region ids, and reopens to the same map', () => {
    const { project } = uploadedWards();
    const text = serializeProject(project);
    const saved = JSON.parse(text);
    expect(saved.spec.geo).toEqual(mapIn(project).geo);
    expect(saved.spec.data.flatMap(Object.keys)).not.toContain('Region id');
    const reopened = parseProject(text);
    expect(reopened.spec).toEqual(project.spec);
  });

  it('publishes no field of the file but the region names in an embed', () => {
    const { project } = uploadedWards();
    const embedded = JSON.stringify(embedDocument(project, { runtime: 'runtime.js', width: 600 }));
    expect(embedded).toContain('Riverside');
    const others = [...COUNCILLORS, 'Springfield', '555-0101', 'Mill Lane', '12040', 'population'];
    expect(others.filter((value) => embedded.includes(value))).toEqual([]);
  });

  it('draws each region of a TopoJSON with no shape ids in its own row’s color', () => {
    const { project } = applied(table(), 'map.uploadGeography', {
      type: 'choropleth',
      name: 'wards',
      features: wardsTopology(),
      objectKey: 'wards',
      idField: 'name',
    });
    const fills = drawnFills(project);
    expect(new Set(fills.slice(0, 4).map(([, fill]) => fill)).size).toBe(4);
    expect(fills.map(([id]) => id)).toEqual(WARDS);
    expect(Object.keys((mapIn(project).geo.features as { objects: object }).objects)).toEqual([
      'wards',
    ]);
  });

  it('makes a symbol map on the shapes when that type was asked for', () => {
    const result = applied(table(), 'map.uploadGeography', {
      type: 'symbolMap',
      name: 'wards',
      features: wardsExtra(),
      idField: 'name',
    });
    expect(result.label).toBe('Change chart type to Symbol map');
    expect(mapIn(result.project).points?.feature).toEqual({
      field: 'Region id',
      type: 'nominal',
    });
    expect(result.project.geography?.match).toEqual({ columns: ['Ward'] });
  });

  it('starts at the height new charts take, and a map already made keeps its own', () => {
    const call = (type: string) => ({
      name: 'map.uploadGeography' as const,
      input: { type, name: 'wards', features: wardsExtra(), idField: 'name' },
    });
    const context = { now: () => 0, newId: () => 'id', newChartHeight: 500 };
    const made = okResult(applyOperation(table(), call('choropleth'), context), 'upload');
    expect(mapIn(made.project).height).toBe(500);
    const { project } = uploadedWards();
    const moved = okResult(applyOperation(project, call('symbolMap'), context), 'upload');
    expect(mapIn(moved.project).height).toBeUndefined();
  });

  it('refuses a field every shape shares and one no shape has, naming the ones to choose', () => {
    const call = { type: 'choropleth', name: 'wards', features: wardsExtra() };
    expect(run(table(), 'map.uploadGeography', { ...call, idField: 'city' })).toMatchObject({
      ok: false,
      reason: 'refused',
      message:
        'Every shape has the same city, so rows could not tell the regions apart. Choose name, ward_id, councillor or population.',
    });
    expect(run(table(), 'map.uploadGeography', { ...call, idField: 'NAME' })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'No shape has a “NAME” field. Choose name, ward_id, councillor, population or city.',
    });
  });

  it('refuses input that is not boundaries, naming the field', () => {
    expect(
      run(table(), 'map.uploadGeography', {
        type: 'choropleth',
        name: 'w',
        features: [],
        idField: 'name',
      }),
    ).toMatchObject({
      ok: false,
      reason: 'input',
      message: '“features” must be GeoJSON or TopoJSON boundaries.',
    });
  });

  it('refuses at the change an upload that would take the project over 20 MB', () => {
    const rows = WARDS.map((Ward, Rate) => ({ Ward, Rate, Note: 'x'.repeat(1_500_000) }));
    // Keep the imported channels and metadata that this test reads.
    const big = newProject({
      mark: 'bar',
      data: rows,
      encoding: {
        x: { field: 'Rate', type: 'quantitative' },
        y: { field: 'Ward', type: 'nominal' },
      },
    });
    expect(serializeProject(big).length).toBeLessThan(20_000_000);
    const padded = wardsExtra();
    for (const feature of padded.features)
      feature.geometry.coordinates[0]?.push(
        ...Array.from({ length: 100_000 }, () => [-87.7, 41.85]),
      );
    expect(
      run(big, 'map.uploadGeography', {
        type: 'choropleth',
        name: 'w',
        features: padded,
        idField: 'name',
      }),
    ).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'This project exceeds 20 MB. Reduce the source data before saving.',
    });
  });
});

describe('map.uploadGeography on a map already on uploaded shapes', () => {
  it('keeps the hand matches the new file has, drops the rest with one notice, and keeps ignored places', () => {
    let { project } = uploadedWards();
    project = applied(project, 'map.assignRegion', { place: 'Harbour', featureId: 'W05' }).project;
    project = applied(project, 'map.assignRegion', {
      place: 'Riverside',
      featureId: 'W01',
    }).project;
    project = applied(project, 'map.ignorePlace', { places: ['EASTFIELD'], ignored: true }).project;
    const smaller = wardsExtra();
    smaller.features = smaller.features.filter(({ properties }) =>
      ['W01', 'W02', 'W03'].includes(properties.ward_id),
    );
    const result = applied(project, 'map.uploadGeography', {
      type: 'choropleth',
      name: 'wards-2024',
      features: smaller,
      idField: 'ward_id',
    });
    expect(result).toMatchObject({
      label: 'Change the map to wards-2024',
      notice:
        'Harbour was matched to Harbor, which is not in wards-2024, so it is unmatched again. Undo brings it back.',
    });
    expect(result.project.geography).toEqual({
      source: { kind: 'embedded', name: 'wards-2024' },
      match: { columns: ['Ward'], assign: { Riverside: 'W01' }, ignore: ['EASTFIELD'] },
    });
    // Only the hand match places a row: Ward's names do not match ward_id.
    expect(regionKeysOf(result.project)).toEqual(['W01', null, null, null, null]);
  });
});

describe('map.setRegionNames', () => {
  it('matches regions by the other kept field, rewriting ids, keys and hand matches, as one step', () => {
    let { project } = uploadedWards();
    project = applied(project, 'map.assignRegion', { place: 'Harbour', featureId: 'W05' }).project;
    const result = applied(project, 'map.setRegionNames', { field: 'name' });
    expect(result.label).toBe('Match regions by their name field');
    const geo = mapIn(result.project).geo;
    expect(geo.idField).toBe('name');
    expect((geo.features as { features: { id: string }[] }).features.map(({ id }) => id)).toEqual(
      WARDS,
    );
    expect(result.project.geography?.match).toEqual({
      columns: ['Ward'],
      assign: { Harbour: 'Harbor' },
    });
    expect(regionKeysOf(result.project)).toEqual(WARDS);
  });

  it('refuses a field the stored shapes do not keep, and a map on a bundled set', () => {
    const { project } = uploadedWards();
    expect(run(project, 'map.setRegionNames', { field: 'councillor' })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'Your boundaries have no “councillor” field. Choose ward_id or name.',
    });
    expect(run(table(), 'map.setRegionNames', { field: 'name' })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'Region names come from your own boundaries. Upload a boundary file to choose them.',
    });
  });
});

describe('the upload operations', () => {
  it('are not tools the assistant or an agent over MCP can call', () => {
    const offered = assistantTools().map(({ operation }) => operation);
    expect(offered.filter((name) => name.startsWith('map.'))).not.toContain('map.uploadGeography');
    expect(offered).not.toContain('map.setRegionNames');
  });
});
