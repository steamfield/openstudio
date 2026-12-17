/**
 * What the assistant and MCP context say about a map's rows: a symbol map drawn from its own rows
 * lists each column and sends each row once, the matched `Region id` never shows for any map
 * type, and a point key that only labels the symbols is data the model may read. Maps are built
 * from pasted tables through the real `chartType.choose`.
 */
import { expect, it } from 'vitest';
import { US_STATES } from '../../test/fixtures/map-geographies';
import {
  applied,
  CHOROPLETH,
  CITY_VISITS,
  pastedTable,
  run,
  STATE_VISITS,
  symbolMapOf,
} from '../../test/fixtures/symbol-map-tables';
import { dataTable } from '../../test/generate/tables-custom';
import { parseProject, type StudioProject } from '../project';
import { buildAssistantContext } from './context';

/** The context with rows sent, without the settings these cases are not about. */
function contextOf(project: StudioProject) {
  const { settings: _settings, ...context } = buildAssistantContext(project, { sendRows: true });
  return context;
}

/** The columns and rows `STATE_VISITS` gives on any map: State and Visits, never Region id. */
const STATE_CONTEXT = {
  columns: [
    {
      name: 'State',
      type: 'text',
      inSource: true,
      inChart: true,
      values: ['Texas', 'Ohio', 'California', 'Georgia'],
      valueCount: 4,
    },
    { name: 'Visits', type: 'number', inSource: true, inChart: true, min: 60, max: 120 },
  ],
  recipe: [],
  rows: {
    rows: dataTable([
      { State: 'Texas', Visits: 120 },
      { State: 'Ohio', Visits: 80 },
      { State: 'California', Visits: 95 },
      { State: 'Georgia', Visits: 60 },
    ]).rows,
    total: 4,
    sample: false,
  },
};

it('lists a coordinate symbol map’s columns and rows once, with its City labels as data', () => {
  expect(contextOf(symbolMapOf(pastedTable(CITY_VISITS)))).toEqual({
    columns: [
      {
        name: 'City',
        type: 'text',
        inSource: true,
        inChart: true,
        values: ['Austin', 'Columbus', 'Atlanta'],
        valueCount: 3,
      },
      { name: 'Lat', type: 'number', inSource: true, inChart: true, min: 30.27, max: 39.96 },
      { name: 'Lon', type: 'number', inSource: true, inChart: true, min: -97.74, max: -83 },
      { name: 'Visits', type: 'number', inSource: true, inChart: true, min: 80, max: 120 },
    ],
    recipe: [],
    rows: { rows: CITY_VISITS, total: 3, sample: false },
  });
});

it('shows a region-placed symbol map’s rows once and without Region id', () => {
  const project = symbolMapOf(pastedTable(STATE_VISITS));
  expect(contextOf(project)).toEqual(STATE_CONTEXT);
  const { settings } = buildAssistantContext(project, { sendRows: true });
  expect((settings as { points: unknown }).points).toEqual({
    key: { field: 'State', type: 'nominal' },
    opacity: 0.85,
    size: { field: 'Visits', type: 'quantitative', scale: { domain: [0, 120], range: [0, 20] } },
  });
});

it('shows a choropleth’s rows without Region id', () => {
  const choropleth = applied(
    run(pastedTable(STATE_VISITS), 'chartType.choose', {
      type: CHOROPLETH,
      geography: 'us-states',
    }),
  ).project;
  expect(contextOf(choropleth)).toEqual(STATE_CONTEXT);
  const { settings } = buildAssistantContext(choropleth, { sendRows: true });
  expect((settings as { encoding: unknown }).encoding).toEqual({
    color: { field: 'Visits', type: 'quantitative', scale: { type: 'linear' } },
  });
});

it('sends points drawn from their own table as point rows, label key included', () => {
  const imported = parseProject(
    JSON.stringify(
      /* Preserve the imported map geometry and channels without gallery defaults. */ {
        type: 'map',
        data: dataTable([{ id: 'tx', State: 'Texas' }]).rows,
        geo: US_STATES.geo,
        encoding: { key: { field: 'id', type: 'nominal' } },
        points: {
          data: dataTable([
            { City: 'Austin', lat: 30.27, lon: -97.74 },
            { City: 'Dallas', lat: 32.78, lon: -96.8 },
          ]).rows,
          key: { field: 'City', type: 'nominal' },
          latitude: { field: 'lat', type: 'quantitative' },
          longitude: { field: 'lon', type: 'quantitative' },
        },
      },
    ),
  );
  const inPoints = { inSource: false, inChart: true, points: true } as const;
  expect(contextOf(imported)).toEqual({
    columns: [
      {
        name: 'State',
        type: 'text',
        inSource: true,
        inChart: true,
        values: ['Texas'],
        valueCount: 1,
      },
      { name: 'City', type: 'text', ...inPoints, values: ['Austin', 'Dallas'], valueCount: 2 },
      { name: 'lat', type: 'number', ...inPoints, min: 30.27, max: 32.78 },
      { name: 'lon', type: 'number', ...inPoints, min: -97.74, max: -96.8 },
    ],
    recipe: [],
    rows: { rows: [{ State: 'Texas' }], total: 1, sample: false },
    pointRows: {
      rows: [
        { City: 'Austin', lat: 30.27, lon: -97.74 },
        { City: 'Dallas', lat: 32.78, lon: -96.8 },
      ],
      total: 2,
      sample: false,
    },
  });
});
