/** Checks the visible edits an author keeps or loses, independent of operation notices. */
import { expect, it } from 'vitest';
import { pastedProject } from '../../test/generate/projects';
import { dataTable } from '../../test/generate/tables-custom';
import { applied, moveNote, PORTRAIT, placeLegend } from '../operations/social-layout.test-support';
import { importConsequences } from './import-consequences';

const table = pastedProject(
  dataTable([
    { State: 'Ohio', Rate: 1 },
    { State: 'Texas', Rate: 2 },
  ]),
);
const chart = applied(table, [
  { name: 'chartType.choose', input: { type: 'bar' } },
  { name: 'text.set', input: { key: 'title', text: 'Rates' } },
  { name: 'annotation.add', input: { draft: { kind: 'text', x: '1', y: 'Ohio', text: 'Low' } } },
  { name: 'labels.setFormat', input: { suffix: '%' } },
  { name: 'colors.setSingleColor', input: { color: '#112233' } },
  { name: 'axis.setRange', input: { axis: 'x', min: 0, max: 5 } },
  moveNote(PORTRAIT, 'phase-3-id', 5, 8),
]);
const notePosition = 'the position of the note “Low” on “Instagram portrait”';

it('distinguishes changed formatting from unchanged notes and saved positions', () => {
  const next = applied(chart, [
    { name: 'text.set', input: { key: 'title', text: 'State rates' } },
    { name: 'labels.setFormat', input: { suffix: ' cents' } },
    { name: 'colors.setSingleColor', input: { color: '#223344' } },
    { name: 'axis.setRange', input: { axis: 'x', min: 0, max: 10 } },
  ]);
  expect(importConsequences(chart, next)).toEqual({
    keeps: ['Keeps the note “Low”', `Keeps ${notePosition}`],
    changes: [
      'Changes the title',
      'Changes the value labels',
      'Changes the colors',
      'Changes the axes',
    ],
    removes: false,
  });
});

it('reports every discarded chart setting and the saved position', () => {
  const next = applied(chart, [
    { name: 'social.reset', input: { targetId: PORTRAIT.id, field: 'all' } },
    { name: 'chartType.choose', input: { type: 'table' } },
  ]);
  expect(importConsequences(chart, next)).toEqual({
    keeps: ['Keeps the title'],
    changes: [
      'Removes the note “Low”',
      'Removes the value labels',
      'Removes the colors',
      'Removes the axes',
      `Removes ${notePosition}`,
    ],
    removes: true,
  });
});

it('requires approval for a lost legend even when its size keeps the note', () => {
  const line = applied(table, [
    {
      name: 'chartType.choose',
      input: { type: 'line', assignment: { labels: ['State'], values: ['Rate'] } },
    },
    { name: 'annotation.add', input: { draft: { kind: 'text', x: 'Ohio', y: '1', text: 'Low' } } },
    moveNote(PORTRAIT, 'phase-3-id', 5, 8),
    placeLegend(PORTRAIT, 'bottom'),
  ]);
  const next = applied(line, [
    { name: 'social.reset', input: { targetId: PORTRAIT.id, field: 'legend' } },
  ]);
  expect(importConsequences(line, next)).toEqual({
    keeps: ['Keeps the title', 'Keeps the note “Low”', 'Keeps the axes', `Keeps ${notePosition}`],
    changes: ['Removes the legend position on “Instagram portrait”'],
    removes: true,
  });
});

it('names a table heading and cell formatting lost in a chart conversion', () => {
  const ref = 'column:Rate';
  const formatted = applied(table, [
    {
      name: 'tableColumn.setCellVisualization',
      input: { ref: 'column:State', visualization: 'category' },
    },
    { name: 'tableColumn.setHeading', input: { ref, heading: 'Annual rate' } },
    { name: 'tableColumn.setFormat', input: { ref, format: '.2f' } },
    { name: 'tableColumn.setCellVisualization', input: { ref, visualization: 'heatmap' } },
  ]);
  const line = applied(formatted, [{ name: 'chartType.choose', input: { type: 'line' } }]);
  expect(importConsequences(formatted, line)).toEqual({
    keeps: ['Keeps the title'],
    changes: [
      'Adds axes',
      'Removes the cell formatting for “State”',
      'Removes the column heading “Annual rate”',
      'Removes the cell formatting for “Rate”',
    ],
    removes: true,
  });
});

it('asks before discarding custom colors and axis formatting when the new chart also has axes and colors', () => {
  const rows = dataTable([
    { State: 'Ohio', Year: 2023, Rate: 1 },
    { State: 'Texas', Year: 2024, Rate: 2 },
  ]);
  const bars = applied(pastedProject(rows), [
    {
      name: 'chartType.choose',
      input: { type: 'bar', assignment: { labels: ['State'], values: ['Rate'] } },
    },
    { name: 'colors.setSingleColor', input: { color: '#112233' } },
    { name: 'axis.setRange', input: { axis: 'x', min: 0, max: 5 } },
  ]);
  const line = applied(bars, [
    { name: 'chartType.choose', input: { type: 'table' } },
    {
      name: 'chartType.choose',
      input: {
        type: 'line',
        assignment: { labels: ['Year'], values: ['Rate'], groupBy: ['State'] },
      },
    },
  ]);
  expect(importConsequences(bars, line)).toEqual({
    keeps: ['Keeps the title'],
    changes: [
      'Changes the colors',
      'Removes custom color settings',
      'Changes the axes',
      'Removes custom axis settings',
    ],
    removes: true,
  });
});

it('names the small multiples lost when a grouped line becomes a table', () => {
  const rows = dataTable([
    { State: 'Ohio', Year: 2023, Rate: 1 },
    { State: 'Ohio', Year: 2024, Rate: 2 },
  ]);
  const assignment = { labels: ['Year'], values: ['Rate'], groupBy: ['State'] };
  const line = applied(pastedProject(rows), [
    { name: 'chartType.choose', input: { type: 'line', assignment } },
    { name: 'columns.setSmallMultiples', input: { on: true } },
  ]);
  const next = applied(line, [{ name: 'chartType.choose', input: { type: 'table' } }]);
  expect(importConsequences(line, next)).toEqual({
    keeps: ['Keeps the title'],
    changes: ['Removes the colors', 'Removes the axes', 'Removes small multiples'],
    removes: true,
  });
});

it('reports a lost chart size while keeping the byline and alt text', () => {
  const line = applied(table, [
    { name: 'chartType.choose', input: { type: 'line' } },
    { name: 'layout.setHeight', input: { height: 400 } },
    { name: 'text.set', input: { key: 'byline', text: 'Pat' } },
    { name: 'text.setAltText', input: { text: 'Rates by state' } },
  ]);
  const next = applied(line, [{ name: 'chartType.choose', input: { type: 'table' } }]);
  expect(importConsequences(line, next)).toEqual({
    keeps: ['Keeps the title', 'Keeps the byline', 'Keeps the alt text'],
    changes: ['Removes the axes', 'Removes the chart size'],
    removes: true,
  });
});

it('lists the author’s table reading settings when switching to a chart', () => {
  const formatted = applied(table, [
    { name: 'table.setStickyFirstColumn', input: { sticky: true } },
    { name: 'table.setSearch', input: { search: true } },
    { name: 'table.setRowsPerPage', input: { rowsPerPage: 5 } },
    { name: 'table.setPhoneLayout', input: { layout: 'cards' } },
    { name: 'tableColumn.setWidth', input: { ref: 'column:State', width: 120 } },
  ]);
  const line = applied(formatted, [{ name: 'chartType.choose', input: { type: 'line' } }]);
  expect(importConsequences(formatted, line)).toEqual({
    keeps: ['Keeps the title'],
    changes: [
      'Adds axes',
      'Removes the sticky first column',
      'Removes table search',
      'Removes the rows per page setting',
      'Removes the phone layout',
      'Removes the cell formatting for “State”',
    ],
    removes: true,
  });
});
