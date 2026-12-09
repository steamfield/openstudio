/**
 * Which rows a map's points keep through a save, and what a symbol map's label column does to
 * what leaves with the chart: the label key comes only from a place column, never forces its
 * column to publish, and goes when the column stops naming every row. Every operation runs
 * through the real `applyOperation`; saves go through `serializeProject` and `parseProject`.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { US_STATES } from '../../test/fixtures/map-geographies';
import {
  applied,
  lazy,
  pastedTable,
  run,
  STATE_VISITS,
  symbolMapOf,
} from '../../test/fixtures/symbol-map-tables';
import { embedDocument } from '../embed-document';
import { attachGeography } from '../geography/attach';
import { parseProject, type StudioProject, serializeProject } from '../project';
import { shippedData } from '../shipped-data';
import { mapOf } from '../spec-kind';

const input = { runtime: 'runtime-hash', width: 640 };

/** A newsletter's subscribers by city: an email per row, so the email column names every row. */
const SUBSCRIBERS = [
  { Email: 'ana@example.org', City: 'Austin', Lat: 30.27, Lon: -97.74, Visits: 120 },
  { Email: 'ben@example.org', City: 'Columbus', Lat: 39.96, Lon: -83, Visits: 80 },
  { Email: 'cy@example.org', City: 'Atlanta', Lat: 33.75, Lon: -84.39, Visits: 95 },
];
const subscriberMap = lazy(() => symbolMapOf(pastedTable(SUBSCRIBERS)));

/** The points layer of a project's map. */
function pointsOf(project: StudioProject) {
  const points = mapOf(project.spec)?.points;
  if (!points) throw new Error('Expected a points layer');
  return points;
}

/** The embedded spec's points layer. */
function embeddedPoints(project: StudioProject) {
  return (embedDocument(project, input).spec as GeoMapSpec).points;
}

/** The project with `columns` as its published columns. */
function publishing(columns: 'chart' | string[]) {
  return applied(run(subscriberMap(), 'published.setColumns', { columns })).project;
}

/** A map imported as a plain spec: Austin and Boston keyed on `id`, with a points layer. */
function importedMap(pointRows: GeoMapSpec['data']): StudioProject {
  const spec: GeoMapSpec = {
    type: 'map',
    data: [
      { id: 'austin', name: 'Austin' },
      { id: 'boston', name: 'Boston' },
    ],
    geo: US_STATES.geo,
    encoding: { key: { field: 'id', type: 'nominal' } },
    points: {
      data: pointRows,
      latitude: { field: 'lat', type: 'quantitative' },
      longitude: { field: 'lon', type: 'quantitative' },
      size: { field: 'pop', type: 'quantitative' },
    },
  };
  return parseProject(JSON.stringify(spec));
}

describe('saving the rows a map’s points draw', () => {
  it('keeps points with the map’s ids but their own columns, and reopens them unchanged', () => {
    const ownRows = [
      { id: 'austin', lat: 30.27, lon: -97.74, pop: 9 },
      { id: 'boston', lat: 42.36, lon: -71.06, pop: 7 },
    ];
    const imported = importedMap(ownRows);
    const text = serializeProject(imported);
    expect(JSON.parse(text).spec.points.data).toEqual(ownRows);
    expect(parseProject(text).spec).toEqual(imported.spec);
  });

  it('keeps a points layer left empty on purpose empty after reopening', () => {
    const imported = importedMap([]);
    const reopened = parseProject(serializeProject(imported));
    expect(pointsOf(reopened).data).toEqual([]);
    expect(reopened.spec).toEqual(imported.spec);
  });

  it('saves a region-placed symbol map’s rows once and reopens to the same map', () => {
    const regionMap = symbolMapOf(pastedTable(STATE_VISITS));
    const text = serializeProject(regionMap);
    expect(JSON.parse(text).spec.points.data).toEqual([]);
    expect(attachGeography(parseProject(text), US_STATES).spec).toEqual(regionMap.spec);
  });
});

describe('the column that labels symbols', () => {
  it('labels symbols by the City column, never by an email that names every row', () => {
    expect(pointsOf(subscriberMap())).toEqual({
      data: mapOf(subscriberMap().spec)?.data,
      key: { field: 'City', type: 'nominal' },
      size: { field: 'Visits', type: 'quantitative' },
      opacity: 0.85,
      longitude: { field: 'Lon', type: 'quantitative' },
      latitude: { field: 'Lat', type: 'quantitative' },
    });
  });

  it('labels symbols by position when no column is headed by a place-name word', () => {
    const contacts = symbolMapOf(
      pastedTable(SUBSCRIBERS.map(({ Email, Lat, Lon, Visits }) => ({ Email, Lat, Lon, Visits }))),
    );
    expect(pointsOf(contacts).key).toBeUndefined();
  });

  it('labels symbols on regions by the matched place column', () => {
    expect(pointsOf(symbolMapOf(pastedTable(STATE_VISITS))).key).toEqual({
      field: 'State',
      type: 'nominal',
    });
  });
});

describe('what leaves with a symbol map labelled by City', () => {
  const coordinates = SUBSCRIBERS.map(({ Lat, Lon, Visits }) => ({ Lat, Lon, Visits }));

  it('ships only the columns the symbols draw under the default policy, labels by position', () => {
    const shipped = shippedData(publishing('chart'));
    expect(shipped.columns).toEqual(['Lat', 'Lon', 'Visits']);
    expect(shipped.rows).toEqual(coordinates);
    expect(shipped.withheld).toEqual(['Email', 'City']);
    expect(shipped.getTheData).toBeNull();
    expect(embeddedPoints(publishing('chart'))).toEqual({
      data: SUBSCRIBERS.map(({ Lat, Lon, Visits }) => ({ Lon, Lat, Visits })),
      size: { field: 'Visits', type: 'quantitative' },
      opacity: 0.85,
      longitude: { field: 'Lon', type: 'quantitative' },
      latitude: { field: 'Lat', type: 'quantitative' },
    });
  });

  it('ships City and labels symbols by it when the published list names it', () => {
    const project = publishing(['City', 'Lat', 'Lon', 'Visits']);
    const shipped = shippedData(project);
    expect(shipped.columns).toEqual(['City', 'Lat', 'Lon', 'Visits']);
    expect(shipped.rows).toEqual(SUBSCRIBERS.map(({ Email: _email, ...row }) => row));
    expect(shipped.withheld).toEqual(['Email']);
    expect(embeddedPoints(project)).toEqual({
      data: SUBSCRIBERS.map(({ City, Lat, Lon, Visits }) => ({ Lon, Lat, Visits, City })),
      key: { field: 'City', type: 'nominal' },
      size: { field: 'Visits', type: 'quantitative' },
      opacity: 0.85,
      longitude: { field: 'Lon', type: 'quantitative' },
      latitude: { field: 'Lat', type: 'quantitative' },
    });
  });

  it('embeds without City, labelled by position, when the published list leaves it out', () => {
    const project = publishing(['Lat', 'Lon', 'Visits']);
    expect(shippedData(project).columns).toEqual(['Lat', 'Lon', 'Visits']);
    expect(embeddedPoints(project)).toEqual(embeddedPoints(publishing('chart')));
  });

  it('offers City in Get the data only when the author lists it', () => {
    const offered = applied(
      run(publishing('chart'), 'published.setGetTheData', { columns: ['City'] }),
    ).project;
    expect(shippedData(offered).getTheData).toEqual({
      columns: ['City'],
      rows: SUBSCRIBERS.map(({ City }) => ({ City })),
    });
    expect(embedDocument(offered, input).getTheData).toBe(true);
    expect(embedDocument(publishing('chart'), input).getTheData).toBe(false);
  });
});

describe('when the label column changes', () => {
  /** The points a symbol map built from `SUBSCRIBERS` has once its label key goes. */
  const unlabelled = (project: StudioProject) => {
    const { key: _key, ...points } = pointsOf(subscriberMap());
    return { ...points, data: pointsOf(project).data };
  };

  it.each([
    ['hidden', 'data.setColumnHidden', { column: 'City', hidden: true }],
    ['deleted', 'data.deleteColumn', { column: 'City' }],
  ])('lets City be %s and labels symbols by position', (_how, name, call) => {
    const result = applied(run(subscriberMap(), name as 'data.deleteColumn', call));
    expect(pointsOf(result.project)).toEqual(unlabelled(result.project));
    expect(pointsOf(result.project).data.map((row) => row.City)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it.each([
    ['repeats a city', 'Austin'],
    ['blanks a city', ''],
  ])('drops the label when a cell edit %s', (_how, value) => {
    const edited = applied(
      run(subscriberMap(), 'data.setCells', {
        start: { row: 1, column: 'City' },
        cells: [[value]],
      }),
    ).project;
    expect(pointsOf(edited)).toEqual(unlabelled(edited));
  });
});
