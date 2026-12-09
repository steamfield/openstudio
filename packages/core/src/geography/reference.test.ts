import type { ChartSpec, GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { ProjectFormatError } from '../errors';
import { applyOperation } from '../operations/apply';
import {
  MAX_PROJECT_BYTES,
  newProject,
  parseProject,
  prepareProject,
  type StudioProject,
  serializeProject,
} from '../project';
import { APP_VERSION } from '../project-format/version';
import { stepsFromPreparation } from '../recipe/legacy';
import { attachGeography } from './attach';
import { checkGeography, needsGeography, withoutBundledGeometry } from './reference';
import {
  type GeographyRef,
  type LoadedGeography,
  REGION_KEY_FIELD,
  UNATTACHED_TOPOLOGY,
} from './types';

/** A square at `west`, `south` with sides of one degree, as a closed ring. */
function square(west: number, south: number): [number, number][] {
  return [
    [west, south],
    [west + 1, south],
    [west + 1, south + 1],
    [west, south + 1],
    [west, south],
  ];
}

/** Four small states as a TopoJSON topology, enriched the way `loadGeography` enriches them. */
const STATES = [
  { id: '01', name: 'Alabama', codes: ['01', 'AL'], aliases: ['Bama'], rate: 2.9 },
  { id: '04', name: 'Arizona', codes: ['04', 'AZ'], aliases: [], rate: 3.6 },
  { id: '06', name: 'California', codes: ['06', 'CA'], aliases: ['Calif'], rate: 5.4 },
  { id: '48', name: 'Texas', codes: ['48', 'TX'], aliases: ['Lone Star State'], rate: 4.2 },
] as const;

const TOPOLOGY = {
  type: 'Topology',
  objects: {
    states: {
      type: 'GeometryCollection',
      geometries: STATES.map(({ id, name, codes, aliases }, index) => ({
        type: 'Polygon',
        id,
        properties: { name, codes: [...codes], aliases: [...aliases] },
        arcs: [[index]],
      })),
    },
  },
  arcs: STATES.map((_state, index) => square(index * 2, 30)),
};

/** A finer layer drawn on zoom, which a saved project must not carry. */
const DETAIL_TOPOLOGY = {
  type: 'Topology',
  objects: {
    counties: {
      type: 'GeometryCollection',
      geometries: [{ type: 'Polygon', id: '01001', arcs: [[0]] }],
    },
  },
  arcs: [square(0, 30)],
};

const LOADED: LoadedGeography = {
  id: 'us-states',
  name: 'US states',
  keyParts: 1,
  geo: {
    features: TOPOLOGY,
    projection: 'mercator',
    idField: 'id',
    detailLayers: [{ id: 'counties', features: DETAIL_TOPOLOGY, minZoom: 4 }],
    zoom: true,
    focus: '01',
  },
};

const STATE_MATCH = { columns: ['State'] };
const BUNDLED: GeographyRef = { source: { kind: 'bundled', id: 'us-states' }, match: STATE_MATCH };
const EMBEDDED: GeographyRef = {
  source: { kind: 'embedded', name: 'My regions' },
  match: STATE_MATCH,
};

/** The table the author brought: places and values, no region ids. */
const SOURCE_ROWS = STATES.map(({ name, rate }) => ({ State: name, Rate: rate }));

/** The same rows with each state's id in `Region id`. */
const KEYED_ROWS = STATES.map(({ id, name, rate }) => ({
  State: name,
  Rate: rate,
  [REGION_KEY_FIELD]: id,
}));

/** The same rows as prepared while the boundaries are not attached, so nothing matches. */
const UNMATCHED_ROWS = SOURCE_ROWS.map((row) => ({ ...row, [REGION_KEY_FIELD]: null }));

/** A choropleth keyed on `Region id` over `data`. */
function mapSpec(geo: GeoMapSpec['geo'], data: GeoMapSpec['data']): GeoMapSpec {
  return {
    type: 'map',
    data,
    geo,
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
    chrome: { title: 'Rate by state' },
  };
}

/**
 * A map project with the boundaries attached; the reader's own zoom and focus differ from the
 * set's. With a geography, its places are matched on State and only the prepared rows carry
 * `Region id`, as the matcher writes it. With none, the map is joined on exact ids and its own
 * table holds a `Region id` column. `newProject` copies the key into `sourceKey`, which a matched
 * map's source does not have, so it is cleared.
 */
function attachedProject(geography: GeographyRef | 'none' = BUNDLED): StudioProject {
  const geo = { ...LOADED.geo, zoom: { maxZoom: 6 }, focus: '06' };
  if (geography === 'none') return newProject(mapSpec(geo, KEYED_ROWS));
  const project = { ...newProject(mapSpec(geo, SOURCE_ROWS)), sourceKey: undefined, geography };
  return prepareProject(project, project.recipe);
}

/** The project as a reader gets it after opening a saved file: valid, with its boundaries missing. */
function unattachedProject(): StudioProject {
  return parseProject(serializeProject(attachedProject()));
}

const chartProject = newProject({
  mark: 'bar',
  data: [
    { Region: 'North', Base: 10 },
    { Region: 'East', Base: 20 },
  ],
  encoding: {
    x: { field: 'Region', type: 'nominal' },
    y: { field: 'Base', type: 'quantitative' },
  },
} satisfies ChartSpec);

const tableProject = newProject({
  type: 'table',
  data: [{ State: 'Alabama', Rate: 2.9 }],
  columns: [{ key: 'State' }, { key: 'Rate' }],
} satisfies TableSpec);

/** The saved form of a spec's `geo`: placeholder boundaries and no detail layers. */
function strippedGeo(geo: GeoMapSpec['geo']): GeoMapSpec['geo'] {
  const { detailLayers: _detailLayers, ...rest } = geo;
  return { ...rest, features: UNATTACHED_TOPOLOGY };
}

describe('saving a map without its bundled boundaries', () => {
  it('writes a bundled map with placeholder boundaries, its rows without Region id, and every other field unchanged', () => {
    const project = attachedProject();
    expect(project.spec.data).toEqual(KEYED_ROWS);
    const saved = JSON.parse(serializeProject(project));

    expect(saved).toEqual({
      ...project,
      version: 3,
      writtenBy: APP_VERSION,
      spec: {
        ...project.spec,
        data: SOURCE_ROWS,
        geo: strippedGeo((project.spec as GeoMapSpec).geo),
      },
    });
    expect(saved.spec.data).toEqual(SOURCE_ROWS);
    expect(saved.spec.geo).not.toHaveProperty('detailLayers');
  });

  it('keeps the geometry of a matched embedded map but not its derived Region id values', () => {
    const project = attachedProject(EMBEDDED);
    expect(project.spec.data).toEqual(KEYED_ROWS);

    const text = serializeProject(project);

    expect(JSON.parse(text)).toEqual({
      ...project,
      version: 3,
      writtenBy: APP_VERSION,
      spec: { ...project.spec, data: SOURCE_ROWS },
    });
    const reopened = parseProject(text);
    expect(needsGeography(reopened)).toBeUndefined();
    expect(reopened.spec.data).toEqual(KEYED_ROWS);
    expect(serializeProject(reopened)).toBe(text);
  });

  it('keeps the geometry and its own Region id column for a map that names no geography', () => {
    const project = attachedProject('none');

    const text = serializeProject(project);

    expect(JSON.parse(text)).toEqual({ ...project, writtenBy: APP_VERSION });
    expect(JSON.parse(text).spec.data).toEqual(KEYED_ROWS);
    expect(needsGeography(parseProject(text))).toBeUndefined();
  });

  it('leaves the project it was given attached', () => {
    const project = attachedProject();
    const before = structuredClone(project);
    const { features, detailLayers } = (project.spec as GeoMapSpec).geo;

    serializeProject(project);
    withoutBundledGeometry(project);

    expect(project).toEqual(before);
    expect((project.spec as GeoMapSpec).geo.features).toBe(features);
    expect((project.spec as GeoMapSpec).geo.detailLayers).toBe(detailLayers);
  });

  it('writes the same text for an unattached project as for the attached one', () => {
    const unattached = unattachedProject();
    expect(needsGeography(unattached)).toBe('us-states');

    expect(serializeProject(unattached)).toBe(serializeProject(attachedProject()));
  });

  it('saves a project that is over 20 MB only because of its bundled geometry', () => {
    // About 24 MB of coordinates in the detail layer, which the saved project leaves out.
    const points = 1_200_000;
    const ring: [number, number][] = Array.from({ length: points }, (_value, index) => [
      Number((100 + (index % 9973) / 997).toFixed(5)),
      Number((100 + (index % 9967) / 991).toFixed(5)),
    ]);
    ring.push(ring[0]);
    const heavy = attachedProject();
    const heavySpec = heavy.spec as GeoMapSpec;
    const project: StudioProject = {
      ...heavy,
      spec: {
        ...heavySpec,
        geo: {
          ...heavySpec.geo,
          detailLayers: [
            {
              id: 'counties',
              features: { ...DETAIL_TOPOLOGY, arcs: [ring] },
              minZoom: 4,
            },
          ],
        },
      },
    };
    expect(JSON.stringify(project).length).toBeGreaterThan(MAX_PROJECT_BYTES);

    const text = serializeProject(project);

    expect(JSON.parse(text)).toEqual({
      ...project,
      version: 3,
      writtenBy: APP_VERSION,
      spec: { ...project.spec, data: SOURCE_ROWS, geo: strippedGeo(heavySpec.geo) },
    });
    expect(parseProject(text).spec).toEqual({
      ...project.spec,
      data: UNMATCHED_ROWS,
      geo: strippedGeo(heavySpec.geo),
    });
  });

  it('keeps unknown top-level keys through a save and an open', () => {
    const project = { ...attachedProject(), futureField: { kept: [1, 'two'] } } as StudioProject;

    const reopened = parseProject(serializeProject(project));

    expect(reopened).toEqual({
      ...project,
      writtenBy: APP_VERSION,
      spec: {
        ...project.spec,
        data: UNMATCHED_ROWS,
        geo: strippedGeo((project.spec as GeoMapSpec).geo),
      },
    });
    expect(needsGeography(reopened)).toBe('us-states');
  });
});

describe('opening a saved map and getting its boundaries back', () => {
  it('reads a saved bundled map, waits for its geography, and restores the spec once it is attached', () => {
    const attached = attachedProject();

    const reopened = parseProject(serializeProject(attached));
    expect(needsGeography(reopened)).toBe('us-states');
    expect(reopened.spec.data).toEqual(UNMATCHED_ROWS);

    const restored = attachGeography(reopened, LOADED);
    expect(needsGeography(restored)).toBeUndefined();
    expect(restored.spec).toEqual(attached.spec);
  });

  it('needs no geography for a chart, a table, a map that names none, an embedded map or a map that still has its geometry', () => {
    expect(needsGeography(chartProject)).toBeUndefined();
    expect(needsGeography(tableProject)).toBeUndefined();
    expect(needsGeography(attachedProject('none'))).toBeUndefined();
    expect(
      needsGeography(parseProject(serializeProject(attachedProject(EMBEDDED)))),
    ).toBeUndefined();
    // A file written with real boundaries and a bundled name, as an older or hand-edited one may be.
    expect(needsGeography(parseProject(JSON.stringify(attachedProject())))).toBeUndefined();
  });
});

describe('attachGeography', () => {
  it('takes the boundaries from the loaded set but keeps every setting the map has, zoom and focus included', () => {
    const project = unattachedProject();
    const authored = {
      ...project,
      spec: {
        ...(project.spec as GeoMapSpec),
        geo: { ...(project.spec as GeoMapSpec).geo, projection: 'equalEarth', rewind: false },
      },
    } as StudioProject;

    const attached = attachGeography(authored, LOADED);

    expect((attached.spec as GeoMapSpec).geo).toEqual({
      features: TOPOLOGY,
      detailLayers: LOADED.geo.detailLayers,
      projection: 'equalEarth',
      rewind: false,
      idField: 'id',
      zoom: { maxZoom: 6 },
      focus: '06',
    });
  });

  it('prepares the rows again from the source and recipe', () => {
    const base = attachedProject();
    const filtered = prepareProject(
      base,
      stepsFromPreparation({ filter: { field: 'State', value: 'Texas' } }),
    );
    expect(filtered.spec.data).toEqual([{ State: 'Texas', Rate: 4.2, [REGION_KEY_FIELD]: '48' }]);
    // A project whose rows were left as the source had them, before its recipe ran.
    const unprepared: StudioProject = {
      ...filtered,
      spec: { ...filtered.spec, data: base.spec.data },
    };

    expect(attachGeography(unprepared, LOADED).spec.data).toEqual(filtered.spec.data);
  });

  it('refuses a loaded set that is a different geography from the one the map names', () => {
    const world: LoadedGeography = { ...LOADED, id: 'world-countries', name: 'World countries' };

    expect(() => attachGeography(unattachedProject(), world)).toThrow(
      new Error(
        'attachGeography was given the world-countries set for a map that names us-states.',
      ),
    );
    expect(() => attachGeography(unattachedProject(), world)).not.toThrow(ProjectFormatError);
  });

  it.each([
    ['a chart', chartProject, 'chart'],
    ['a table', tableProject, 'table'],
  ])('refuses to attach boundaries to %s', (_kind, project, kind) => {
    expect(() => attachGeography(project, LOADED)).toThrow(
      new Error(`attachGeography was given a ${kind} project; it attaches only to a map.`),
    );
    expect(() => attachGeography(project, LOADED)).not.toThrow(ProjectFormatError);
  });
});

describe('checkGeography', () => {
  it.each([
    ['a bundled source with no match', { source: { kind: 'bundled', id: 'us-states' } }],
    ['a bundled source with a match', BUNDLED],
    ['an embedded source with no name', { source: { kind: 'embedded' } }],
    ['an embedded source with a name', { source: { kind: 'embedded', name: 'My regions' } }],
    [
      'a match with one column, assignments and ignored places',
      {
        source: { kind: 'bundled', id: 'us-states' },
        match: { columns: ['State'], assign: { Lone: '48' }, ignore: ['Total'] },
      },
    ],
    [
      'a match with two columns',
      {
        source: { kind: 'bundled', id: 'us-counties' },
        match: { columns: ['County', 'State'] },
      },
    ],
  ])('returns %s as it was given', (_name, value) => {
    expect(checkGeography(value)).toEqual(value);
  });

  const source = { kind: 'bundled', id: 'us-states' };
  const columnsRefusal =
    'The project\'s "geography.match.columns" field must list one or two column names.';
  it.each([
    ['a non-object', 'us-states', 'The project\'s "geography" field must be an object.'],
    ['a list', [], 'The project\'s "geography" field must be an object.'],
    ['a missing source', {}, 'The project\'s "geography.source" field must be an object.'],
    [
      'an unknown source kind',
      { source: { kind: 'remote' } },
      'The project\'s "geography.source.kind" field must be "bundled" or "embedded".',
    ],
    [
      'an unknown bundled id',
      { source: { kind: 'bundled', id: 'moon-craters' } },
      'This map uses the geography “moon-craters”, which this version does not have. Update OpenStudio to open it.',
    ],
    [
      'an unknown bundled id longer than 40 characters, cut',
      { source: { kind: 'bundled', id: `regions-${'x'.repeat(40)}` } },
      `This map uses the geography “regions-${'x'.repeat(32)}…”, which this version does not have. Update OpenStudio to open it.`,
    ],
    [
      'a bundled id that is not text',
      { source: { kind: 'bundled', id: 7 } },
      'The project\'s "geography.source.id" field must be text.',
    ],
    ['no match columns', { source, match: { columns: [] } }, columnsRefusal],
    [
      'match columns that are not text',
      { source, match: { columns: ['State', 2] } },
      columnsRefusal,
    ],
    [
      'more than two match columns',
      { source, match: { columns: ['A', 'B', 'C'] } },
      columnsRefusal,
    ],
    [
      'an assignment to something that is not text',
      { source, match: { columns: ['State'], assign: { Texas: 48 } } },
      'The project\'s "geography.match.assign" field must map each place to a feature id.',
    ],
    [
      'ignored places that are not a text list',
      { source, match: { columns: ['State'], ignore: 'Total' } },
      'The project\'s "geography.match.ignore" field must be a list of places.',
    ],
    [
      'an unknown key',
      { source, region: 'us' },
      'The project\'s "geography" field has an unknown key "region".',
    ],
  ])('refuses %s, naming the field', (_name, value, message) => {
    expect(() => checkGeography(value)).toThrow(new ProjectFormatError(message));
  });

  it('refuses a malformed geography when a project file is opened', () => {
    const text = JSON.stringify({
      ...attachedProject(),
      geography: { source: { kind: 'bundled', id: 'moon-craters' } },
    });

    expect(() => parseProject(text)).toThrow(
      new ProjectFormatError(
        'This map uses the geography “moon-craters”, which this version does not have. Update OpenStudio to open it.',
      ),
    );
  });
});

describe('editing an unattached map', () => {
  it('applies a map setting and leaves the boundaries unattached', () => {
    const project = unattachedProject();

    const result = applyOperation(
      project,
      { name: 'map.setZoom', input: { zoom: true } },
      { now: () => 0, newId: () => 'id' },
    );

    if (!result.ok) throw new Error(result.message);
    expect(result.label).toBe('Let readers zoom the map');
    expect((result.project.spec as GeoMapSpec).geo).toEqual({
      ...(project.spec as GeoMapSpec).geo,
      zoom: true,
    });
    expect(needsGeography(result.project)).toBe('us-states');
  });
});
