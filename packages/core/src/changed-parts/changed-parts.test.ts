/** Two versions of a chart name the parts that differ, and nothing for what only looks different. */
import { type ChartSpec, resolveTheme } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { brokenFilterChart } from '../../test/fixtures/broken-recipe';
import { requiredTheme } from '../../test/fixtures/built-in-theme';
import { v1Fixtures } from '../../test/fixtures/v1-fixtures';
import { pastedProject } from '../../test/generate/projects';
import { dataTable } from '../../test/generate/tables-custom';
import { changedParts, isChartPart } from '../changed-parts';
import { importDelimited } from '../document';
import { newProject, parseProject, type StudioProject, serializeProject } from '../project';
import { chartOf, isSupported } from '../spec-kind';
import {
  after,
  BARS,
  DOTS,
  LINES,
  NEXT_ROWS,
  NOTED,
  REGIONS,
  STATE_TABLE,
  SYMBOLS,
} from './operations.test-support';

/** `project` with its chart changed by hand, as an edit in a text editor would. */
function withChart(project: StudioProject, edit: (chart: ChartSpec) => ChartSpec): StudioProject {
  const chart = chartOf(project.spec);
  if (!chart) throw new Error('Expected a chart.');
  return { ...project, spec: edit(chart) };
}

/** `value` with the keys of every object in it in the opposite order. */
function withKeysReversed<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withKeysReversed) as T;
  if (typeof value !== 'object' || value === null) return value;
  const reversed = Object.entries(value).reverse();
  return Object.fromEntries(reversed.map(([key, child]) => [key, withKeysReversed(child)])) as T;
}

const APPLIED = after(BARS, {
  name: 'theme.apply',
  input: { theme: requiredTheme('broadsheet') },
});

it('knows its own names and any note', () => {
  expect(['title', 'axis:x', 'note:annotation-2'].every(isChartPart)).toBe(true);
  expect(['axis', 'note:', 'chrome:title', ''].some(isChartPart)).toBe(false);
});

describe('what makes no difference', () => {
  const samples = referencePatterns.map(({ id, spec }) => {
    if (!isSupported(spec)) throw new Error(`Sample ${id} is outside Studio's supported types.`);
    return { id, project: newProject(spec) };
  });
  const made = Object.entries({ BARS, DOTS, LINES, NOTED, REGIONS, STATE_TABLE, SYMBOLS }).map(
    ([id, project]) => ({ id, project }),
  );

  it.each([...samples, ...made])('opening and saving $id unchanged', ({ project }) => {
    const opened = parseProject(serializeProject(project));
    expect(changedParts(project, opened)).toEqual([]);
    expect(changedParts(opened, parseProject(serializeProject(opened)))).toEqual([]);
  });

  it.each(v1Fixtures)('the $name project saved in version 1 and saved again today', ({ text }) => {
    const opened = parseProject(text);
    expect(changedParts(opened, parseProject(serializeProject(opened)))).toEqual([]);
  });

  it('two saved versions and builds of the same chart', () => {
    const newer = { ...BARS, version: 5, writtenBy: '99.0.0' } as unknown as StudioProject;
    expect(changedParts(BARS, newer)).toEqual([]);
  });

  it('the order of keys', () => {
    expect(changedParts(NOTED, withKeysReversed(NOTED))).toEqual([]);
  });

  it('a setting written out at its default, or left empty', () => {
    const spelledOut = withChart({ ...BARS, published: { columns: 'chart' } }, (chart) => ({
      ...chart,
      watermark: true,
      crosshair: false,
      legend: {},
      labels: { density: 'auto' },
      overrides: { compact: {} },
      chrome: { ...chart.chrome, footer: '' },
    }));
    expect(changedParts(BARS, spelledOut)).toEqual([]);
  });

  it('a snapshot rebuilt from the same theme, with a default spelled out', () => {
    const { spacing: _spacing, ...config } = requiredTheme('broadsheet').config;
    const older = withChart(APPLIED, (chart) => ({ ...chart, theme: config }));
    const rebuilt = withChart(APPLIED, (chart) => ({
      ...chart,
      theme: { ...config, spacing: resolveTheme(config).spacing },
    }));
    expect(rebuilt.spec.theme).not.toEqual(older.spec.theme);
    expect(changedParts(older, rebuilt)).toEqual([]);
  });

  it('a part changed and changed back', () => {
    const shown = after(BARS, { name: 'axis.setGrid', input: { axis: 'y', choice: 'on' } });
    const undone = after(shown, { name: 'axis.setGrid', input: { axis: 'y', choice: 'auto' } });
    expect(changedParts(BARS, shown)).toEqual(['axis:y']);
    expect(changedParts(BARS, undone)).toEqual([]);
  });
});

it('lists the parts in one order, with the notes after the labels', () => {
  const edited = after(
    NOTED,
    { name: 'layout.setHeight', input: { height: 480 } },
    { name: 'annotation.remove', input: { ref: 'annotation:new-1' } },
    { name: 'labels.setEndpointLabels', input: { choice: 'on' } },
    { name: 'text.setAltText', input: { text: 'A rising line' } },
    { name: 'document.rename', input: { title: 'Rates rose' } },
  );
  expect(changedParts(NOTED, edited)).toEqual(['title', 'alt', 'labels', 'note:new-1', 'size']);
});

describe('a theme', () => {
  it('with another id is another theme, even in the same colors', () => {
    const copy = { ...requiredTheme('broadsheet'), id: 'newsroom', name: 'Newsroom' };
    const moved = after(APPLIED, { name: 'theme.apply', input: { theme: copy } });
    expect(moved.spec.theme).toEqual(APPLIED.spec.theme);
    expect(changedParts(APPLIED, moved)).toEqual(['theme']);
  });

  it('that draws differently under the same id is changed', () => {
    const recolored = withChart(APPLIED, (chart) => ({
      ...chart,
      theme: { ...chart.theme, colors: { categorical: ['#123456', '#654321'] } },
    }));
    expect(changedParts(APPLIED, recolored)).toEqual(['theme']);
  });

  it('takes the colors an author chose with it, and both are named', () => {
    const painted = after(BARS, { name: 'colors.setSingleColor', input: { color: '#b3412c' } });
    const themed = after(painted, {
      name: 'theme.apply',
      input: { theme: requiredTheme('broadsheet') },
    });
    expect(changedParts(painted, themed)).toEqual(['colors', 'theme']);
  });
});

describe('a change of type', () => {
  const WITHOUT_LEGEND = after(LINES, { name: 'legend.setShown', input: { choice: 'off' } });
  const TO_BARS = {
    name: 'chartType.choose',
    input: { type: 'column', assignment: { labels: ['Year'], values: ['Rate'] } },
  } as const;

  it('to a table names the type, what the chart lost and the table', () => {
    const table = after(NOTED, { name: 'chartType.choose', input: { type: 'table' } });
    expect(changedParts(NOTED, table)).toEqual(['type', 'columns', 'note:new-1', 'table']);
  });

  it('names the legend it dropped as well', () => {
    const bars = after(WITHOUT_LEGEND, {
      ...TO_BARS,
      input: { type: 'table' },
    });
    expect(changedParts(WITHOUT_LEGEND, bars)).toEqual(['type', 'columns', 'legend', 'table']);
  });

  it('names an axis set after it as well', () => {
    const changed = after(
      LINES,
      { name: 'chartType.choose', input: { type: 'stacked-area' } },
      { name: 'axis.setTitle', input: { axis: 'y', title: 'Percent' } },
    );
    expect(changedParts(LINES, changed)).toEqual(['type', 'axis:y']);
  });
});

describe('notes', () => {
  const [first, second] = [
    { type: 'text', x: '2023-01-01', y: 10, text: 'Start' },
    { type: 'text', x: '2025-01-01', y: 17, text: 'End' },
  ] as const;

  it('without ids are matched by position and named by it', () => {
    const before = withChart(LINES, (chart) => ({ ...chart, annotations: [first, second] }));
    const moved = withChart(LINES, (chart) => ({
      ...chart,
      annotations: [first, { ...second, y: 20 }],
    }));
    const removed = withChart(LINES, (chart) => ({ ...chart, annotations: [first] }));
    expect(changedParts(before, moved)).toEqual(['note:annotation-2']);
    expect(changedParts(before, removed)).toEqual(['note:annotation-2']);
  });

  it('in another order are the same notes', () => {
    const notes = [
      { ...first, id: 'start' },
      { ...second, id: 'end' },
    ];
    const before = withChart(LINES, (chart) => ({ ...chart, annotations: notes }));
    const after = withChart(LINES, (chart) => ({ ...chart, annotations: [...notes].reverse() }));
    expect(changedParts(before, after)).toEqual([]);
  });

  it('that differ at one width are named once', () => {
    const phone = withChart(NOTED, (chart) => ({
      ...chart,
      overrides: { compact: { annotations: [{ ...first, id: 'new-1' }] } },
    }));
    expect(changedParts(NOTED, phone)).toEqual(['note:new-1']);
  });
});

describe('rows', () => {
  it.each([
    ['a map colored by value', REGIONS],
    ['a symbol map', SYMBOLS],
  ])('on %s name the data and not the scale that follows them', (_kind, map) => {
    const cell = { start: { row: 3, column: 'Rate' }, cells: [['90']] };
    const edited = after(map, { name: 'data.setCells', input: cell });
    const replaced = after(map, {
      name: 'data.replaceData',
      input: { imported: NEXT_ROWS, mapping: {} },
    });
    expect(changedParts(map, edited)).toEqual(['data']);
    expect(changedParts(map, replaced)).toEqual(['data']);
  });

  it('on a map in equal steps move the breaks without a color choice', () => {
    const stepped = after(REGIONS, {
      name: 'map.setColorScale',
      input: { mode: 'stepped', method: 'equal', classes: 3 },
    });
    const edited = after(stepped, {
      name: 'data.setCells',
      input: { start: { row: 3, column: 'Rate' }, cells: [['90']] },
    });
    expect(edited.spec).not.toMatchObject({ encoding: (stepped.spec as ChartSpec).encoding });
    expect(changedParts(stepped, edited)).toEqual(['data']);
  });

  it('stacked by several Values are the columns, and a filter beside them is the recipe', () => {
    const stacked = after(STATE_TABLE, {
      name: 'chartType.choose',
      input: {
        type: 'grouped-column',
        assignment: { labels: ['State'], values: ['Rate', 'Goal'] },
      },
    });
    const widened = after(stacked, {
      name: 'columns.set',
      input: { role: 'values', columns: ['Rate', 'Goal', 'Lat'] },
    });
    const filtered = after(stacked, {
      name: 'data.setFilter',
      input: { column: 'Area', value: 'West' },
    });
    expect(changedParts(stacked, widened)).toEqual(['columns']);
    expect(changedParts(stacked, filtered)).toEqual(['recipe']);
  });
});

it('a highlight on bars is not a color choice, on or off', () => {
  const on = after(BARS, { name: 'colors.setHighlight', input: { values: ['Texas'] } });
  const off = after(on, { name: 'colors.setHighlight', input: { values: [] } });
  expect(changedParts(BARS, on)).toEqual(['highlight']);
  expect(changedParts(on, off)).toEqual(['highlight']);
});

describe('a stepped map with a total beside its regions', () => {
  const csv = (scale: number) =>
    dataTable(
      ['Alabama', 'California', 'Georgia', 'Texas', 'Ohio', 'United States'].map(
        (State, index) => ({
          State,
          Rate: (State === 'United States' ? 500 : 3 + index * index) * scale,
        }),
      ),
    );
  const stepped = after(
    pastedProject(csv(1)),
    { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-states' } },
    { name: 'map.setColorScale', input: { mode: 'stepped', method: 'equal', classes: 4 } },
  );

  it('keeps its equal steps through new data, so only the data changed', () => {
    const imported = importDelimited(csv(2).csv);
    const replaced = after(stepped, {
      name: 'data.replaceData',
      input: { imported, mapping: {} },
    });
    expect(changedParts(stepped, replaced)).toEqual(['data']);
  });

  it('changes color when its author types the breaks', () => {
    const typed = after(stepped, {
      name: 'map.setColorScale',
      input: { mode: 'stepped', method: 'custom', breaks: [5, 10, 15] },
    });
    expect(changedParts(stepped, typed)).toEqual(['colors']);
  });
});

it('typed breaks that happen to be evenly spaced are a color choice', () => {
  const places = ['Alabama', 'California', 'Georgia', 'Texas', 'Ohio', 'Iowa', 'Utah'];
  const rates = [0, 2, 3, 4, 30, 60, 90];
  const map = after(
    pastedProject(dataTable(places.map((State, index) => ({ State, Rate: rates[index] })))),
    { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-states' } },
  );
  const stepped = (breaks: number[]) =>
    after(map, {
      name: 'map.setColorScale',
      input: { mode: 'stepped', method: 'custom', breaks },
    });
  // Both sets cut the values from one of them to another: 0 to 30, and 0 to 60.
  expect(changedParts(stepped([10, 20]), stepped([20, 40]))).toEqual(['colors']);
  const zoomed = after(stepped([20, 40]), { name: 'map.setZoom', input: { zoom: true } });
  expect(new Set(changedParts(stepped([10, 20]), zoomed))).toEqual(new Set(['colors', 'map']));
});

it('an edit to a chart whose recipe names a missing column is not a change to its data', () => {
  const broken = brokenFilterChart();
  const renamed = after(broken, { name: 'document.rename', input: { title: 'Sales' } });
  expect(changedParts(broken, renamed)).toEqual(['title']);
});
