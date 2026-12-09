/**
 * What a map publishes: the place columns it matches on ship with its values, in the author's
 * column order, so a reader of the CSV can tell which place each value belongs to. Rows the author
 * left off the map do not ship; rows whose place only matched nothing do. `Region id` never
 * ships in the CSV. Each case is a table pasted and made a map the way the editor does it.
 */
import { exportCSV } from '@opendata-ai/openchart-vanilla';
import { describe, expect, it } from 'vitest';
import { US_COUNTIES } from '../../test/fixtures/map-geographies';
import {
  applied,
  CHOOSE_SYMBOLS_ON_STATES,
  CITY_VISITS,
  pastedTable,
  run,
  STATE_VISITS,
  symbolMapOf,
} from '../../test/fixtures/symbol-map-tables';
import { embedDocument } from '../embed-document';
import { publishedSentence, shippedData } from '../shipped-data';

const csvOf = (project: Parameters<typeof shippedData>[0]) => exportCSV(shippedData(project).rows);

describe('a choropleth', () => {
  const pasted = pastedTable([
    { State: 'Alabama', Rate: 2.9 },
    { State: 'California', Rate: 5.4 },
    { State: 'Atlantis', Rate: 3 },
    { State: 'Texas', Rate: 4.2 },
    { State: 'United States', Rate: 4.1 },
  ]);
  const map = applied(
    run(pasted, 'chartType.choose', { type: 'choropleth', geography: 'us-states' }),
  ).project;
  const leftOff = applied(
    run(map, 'map.ignorePlace', { places: ['United States'], ignored: true }),
  ).project;

  it('ships its place column, keeps the unmatched row, and leaves off the total the author left off', () => {
    expect(csvOf(leftOff)).toBe('State,Rate\nAlabama,2.9\nCalifornia,5.4\nAtlantis,3\nTexas,4.2');
    expect(publishedSentence(shippedData(leftOff)).text).toBe(
      'the State and Rate columns, 4 rows.',
    );
  });

  it('ships the total too while no one has left it off', () => {
    expect(csvOf(map)).toBe(
      'State,Rate\nAlabama,2.9\nCalifornia,5.4\nAtlantis,3\nTexas,4.2\nUnited States,4.1',
    );
  });

  it('embeds the same rows with their region ids', () => {
    expect(embedDocument(leftOff, { runtime: 'r', width: 640 }).spec.data).toEqual([
      { State: 'Alabama', Rate: 2.9, 'Region id': '01' },
      { State: 'California', Rate: 5.4, 'Region id': '06' },
      { State: 'Atlantis', Rate: 3, 'Region id': null },
      { State: 'Texas', Rate: 4.2, 'Region id': '48' },
    ]);
  });
});

it('a county map ships both its County and State columns', () => {
  const pasted = pastedTable([
    { County: 'Multnomah County', State: 'Oregon', Rate: 6.1 },
    { County: 'Washington County', State: 'Oregon', Rate: 4.4 },
    { County: 'Washington County', State: 'Georgia', Rate: 3.8 },
  ]);
  const map = applied(
    run(
      pasted,
      'chartType.choose',
      { type: 'choropleth', geography: 'us-counties' },
      { 'us-counties': US_COUNTIES },
    ),
  ).project;
  expect(map.geography?.match?.columns).toEqual(['County', 'State']);
  expect(csvOf(map)).toBe(
    'County,State,Rate\nMultnomah County,Oregon,6.1\nWashington County,Oregon,4.4\nWashington County,Georgia,3.8',
  );
});

it('a symbol map on regions ships its place column with the size column', () => {
  const map = applied(
    run(pastedTable(STATE_VISITS), 'chartType.choose', CHOOSE_SYMBOLS_ON_STATES),
  ).project;
  expect(csvOf(map)).toBe('State,Visits\nTexas,120\nOhio,80\nCalifornia,95\nGeorgia,60');
});

it('a symbol map by coordinates ships the columns its symbols read, as before', () => {
  expect(csvOf(symbolMapOf(pastedTable(CITY_VISITS)))).toBe(
    'Lat,Lon,Visits\n30.27,-97.74,120\n39.96,-83,80\n33.75,-84.39,95',
  );
});
