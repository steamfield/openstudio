/** The calls that plot the one number column an author names, for every kind of chart type. */
import { describe, expect, test } from 'vitest';
import { applyOk } from '../../test/fixtures/operation-assertions';
import {
  applied,
  CHOOSE_SYMBOLS_ON_STATES,
  CHOROPLETH,
  mapIn,
  run,
} from '../../test/fixtures/symbol-map-tables';
import { newChartFromText } from '../new-chart';
import type { StudioProject } from '../project';
import { readAssignment } from './assign';
import type { ColumnAssignment, GalleryTypeId } from './types';
import { SeveralValuesError, valueColumnCalls, valueRefusal } from './value-column';

const ELECTIONS = newChartFromText(
  [
    'Day,Name,Party,Votes,Share,Turnout',
    '2024-01-01,Ada,Red,40,4,61',
    '2024-01-02,Ben,Blue,30,3,62',
    '2024-01-03,Cy,Green,20,2,63',
  ].join('\n'),
);
const STATES = newChartFromText(
  'State,price_2019,price_2025\nTexas,10,14\nOhio,8,9\nCalifornia,20,31',
);

const chosen = (table: StudioProject, type: GalleryTypeId) =>
  applyOk(table, 'chartType.choose', { type }).project;

/** `project` after the calls that plot `value`, which must not be refused. */
function plotting(project: StudioProject, value: string): StudioProject {
  const calls = valueColumnCalls(project, value);
  if (!Array.isArray(calls)) throw new Error(calls.message);
  return calls.reduce((next, { name, input }) => applied(run(next, name, input)).project, project);
}

const columnsOf = ({ spec, recipe }: StudioProject) => readAssignment(spec, recipe);
const refused = (message: string) => ({ ok: false, reason: 'refused', message });

describe('a type with roles', () => {
  test.each<[GalleryTypeId, ColumnAssignment]>([
    ['bar', { labels: ['Name'], values: ['Turnout'] }],
    ['stacked-column', { labels: ['Day'], values: ['Turnout'], groupBy: ['Name'] }],
    ['range', { labels: ['Name'], values: ['Turnout'], end: ['Share'] }],
    ['line', { labels: ['Day'], values: ['Turnout'] }],
    ['donut', { labels: ['Name'], values: ['Turnout'] }],
    ['histogram', { values: ['Turnout'] }],
    ['point', { x: ['Votes'], y: ['Turnout'] }],
  ])('%s plots the named column and fills its other roles', (type, assignment) => {
    expect(columnsOf(plotting(chosen(ELECTIONS, type), 'Turnout'))).toEqual(assignment);
  });

  test('a scatter plot whose X was the named column takes another column for X', () => {
    expect(columnsOf(plotting(chosen(ELECTIONS, 'point'), 'Votes'))).toEqual({
      x: ['Share'],
      y: ['Votes'],
    });
  });

  test('a line over repeated dates keeps the group that tells them apart', () => {
    const long = newChartFromText(
      'Day,City,Low,High\n2024-01-01,Rome,1,9\n2024-01-01,Oslo,-4,2\n2024-01-02,Rome,2,8\n2024-01-02,Oslo,-6,1',
    );
    expect(columnsOf(plotting(chosen(long, 'line'), 'High'))).toEqual({
      labels: ['Day'],
      values: ['High'],
      groupBy: ['City'],
    });
  });

  test('labels an author chose stay when they are not the first text column', () => {
    const byParty = applyOk(ELECTIONS, 'chartType.choose', {
      type: 'bar',
      assignment: { labels: ['Party'], values: ['Votes'] },
    }).project;
    expect(columnsOf(plotting(byParty, 'Share'))).toEqual({ labels: ['Party'], values: ['Share'] });
  });
});

describe('a map', () => {
  test('a choropleth colors by the named column on the scale a new map has', () => {
    const map = applied(
      run(STATES, 'chartType.choose', { type: CHOROPLETH, geography: 'us-states' }),
    ).project;
    expect(mapIn(map).encoding.color?.field).toBe('price_2019');
    expect(mapIn(plotting(map, 'price_2025')).encoding.color).toEqual({
      field: 'price_2025',
      type: 'quantitative',
      scale: { type: 'linear' },
    });
  });

  test('a symbol map sizes by the named column', () => {
    const map = applied(run(STATES, 'chartType.choose', CHOOSE_SYMBOLS_ON_STATES)).project;
    expect(mapIn(map).points?.size?.field).toBe('price_2019');
    expect(mapIn(plotting(map, 'price_2025')).points?.size).toEqual({
      field: 'price_2025',
      type: 'quantitative',
      scale: { domain: [0, 31], range: [0, 20] },
    });
  });

  test('a map lists the author columns and never the matched region ids', () => {
    const map = applied(
      run(STATES, 'chartType.choose', { type: CHOROPLETH, geography: 'us-states' }),
    ).project;
    expect(valueColumnCalls(map, 'Region id')).toEqual(
      refused(
        '“Region id” is hidden or identifies rows, so it cannot be the value. Number columns: price_2019, price_2025.',
      ),
    );
  });
});

describe('refusals', () => {
  const bar = chosen(ELECTIONS, 'bar');
  const NUMBERS = 'Number columns: Votes, Share, Turnout.';

  test.each([
    ['an unknown column', 'Seats', `There is no “Seats” column in the data. ${NUMBERS}`],
    ['an empty name', '', `There is no “” column in the data. ${NUMBERS}`],
    ['a text column', 'Party', `“Party” is read as text, so it cannot be the value. ${NUMBERS}`],
    ['a date column', 'Day', `“Day” is read as dates, so it cannot be the value. ${NUMBERS}`],
    [
      'the row identity',
      '_rowId',
      `“_rowId” is hidden or identifies rows, so it cannot be the value. ${NUMBERS}`,
    ],
  ])('%s is refused with the number columns', (_case, value, message) => {
    expect(valueColumnCalls(bar, value)).toEqual(refused(message));
  });

  test('a hidden column is refused, and no list names it', () => {
    const hidden = { ...bar, columns: { ...bar.columns, Share: { hidden: true } } };
    expect(valueColumnCalls(hidden, 'Share')).toEqual(
      refused(
        '“Share” is hidden or identifies rows, so it cannot be the value. Number columns: Votes, Turnout.',
      ),
    );
    expect(valueColumnCalls(hidden, 'Seats')).toEqual(
      refused('There is no “Seats” column in the data. Number columns: Votes, Turnout.'),
    );
  });

  test('a numeric column that identifies the source rows is refused and left out of the list', () => {
    expect(valueColumnCalls({ ...bar, sourceKey: 'Share' }, 'Share')).toEqual(
      refused(
        '“Share” is hidden or identifies rows, so it cannot be the value. Number columns: Votes, Turnout.',
      ),
    );
  });

  test('a wide table lists eight number columns and counts the rest', () => {
    const names = Array.from({ length: 11 }, (_, index) => `n${index + 1}`);
    const wide = newChartFromText(
      `Name,${names.join(',')}\nAda,${names.map(() => 1).join(',')}\nBen,${names.map(() => 2).join(',')}`,
    );
    expect(valueColumnCalls(chosen(wide, 'bar'), 'missing')).toEqual(
      refused(
        'There is no “missing” column in the data. Number columns: n1, n2, n3, n4, n5, n6, n7, n8 and 3 more.',
      ),
    );
  });

  test('a map whose symbols have rows of their own keeps them', () => {
    const symbols = applied(run(STATES, 'chartType.choose', CHOOSE_SYMBOLS_ON_STATES)).project;
    const map = mapIn(symbols);
    const points = { ...map.points!, data: map.points!.data.map((row) => ({ ...row, Staff: 4 })) };
    expect(valueColumnCalls({ ...symbols, spec: { ...map, points } }, 'price_2025')).toEqual(
      refused(
        "“price_2025” was not plotted, because this map's symbols have rows of their own. Leave out value to keep them as they are.",
      ),
    );
    const project = { ...symbols, spec: { ...map, points } };
    expect(valueRefusal(project, 'symbolMap', 'price')).toBeUndefined();
    expect(valueRefusal(project, 'point', 'price')).toMatchObject({
      message: expect.stringContaining('There is no “price” column in the data.'),
    });
  });

  test('a table refuses any column, since it shows them all', () => {
    expect(valueColumnCalls(ELECTIONS, 'Votes')).toEqual(
      refused(
        '“Votes” was not plotted, because a table shows every column. Leave out value, or name a chart type from list_chart_types.',
      ),
    );
  });
});

describe('a type refused for having no Group by', () => {
  /** What refusing `type` for `table` says to an author, and the choices it carries. */
  function refusedChoice(table: StudioProject, type: GalleryTypeId, assignment?: ColumnAssignment) {
    const result = run(table, 'chartType.choose', { type, assignment });
    if (result.ok) throw new Error(`${type} was not refused.`);
    const { message, cause } = result;
    return { message, choices: cause instanceof SeveralValuesError ? cause.choices : undefined };
  }

  test('keeps its sentence and lists the number columns readers may see', () => {
    const table = newChartFromText('State,a,b,secret\nTexas,1,2,3\nOhio,4,5,6');
    const hidden = { ...table, columns: { ...table.columns, secret: { hidden: true } } };
    expect(refusedChoice(hidden, 'grouped-bar')).toEqual({
      message: 'Grouped bar charts need Group by or several Values. Number columns: a, b.',
      choices: 'Grouped bar charts need Group by or several Values. Number columns: a, b.',
    });
  });

  test('does not offer a number column its Labels took', () => {
    const assignment = { labels: ['Week'], values: ['a'] };
    const table = newChartFromText('Week,State,a,b\n1,Ohio,10,20\n2,Ohio,30,40');
    expect(refusedChoice(table, 'stacked-area', assignment).choices).toBe(
      'Stacked area charts need Group by or several Values. Number columns: a, b.',
    );
    const narrow = newChartFromText('Week,State,a\n1,Ohio,10\n2,Ohio,30');
    expect(refusedChoice(narrow, 'stacked-area', assignment)).toEqual({
      message: 'Stacked area charts need Group by.',
      choices: undefined,
    });
  });

  test('offers nothing when several values are refused for another reason', () => {
    const table = newChartFromText('State,a,b\nTexas,1,2\nTexas,3,4\nOhio,5,6');
    const assignment = { labels: ['State'], values: ['a', 'b'] };
    expect(refusedChoice(table, 'grouped-bar', assignment)).toEqual({
      message: '1 category repeats. Sum them, average them, or show a table.',
      choices: undefined,
    });
  });

  test('offers nothing when another role is what is missing', () => {
    expect(refusedChoice(STATES, 'grouped-bar', { values: ['price_2019'] })).toEqual({
      message: 'Grouped bar charts need Labels.',
      choices: undefined,
    });
  });
});
