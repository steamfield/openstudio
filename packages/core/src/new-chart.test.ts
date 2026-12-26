import { validateSpec } from '@opendata-ai/openchart-engine';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { describe, expect, it, vi } from 'vitest';
import { revenueSpec } from '../samples/patterns';
import { importDelimited } from './document';
import { DEFAULT_IMAGE_OPTIONS, imageSpec } from './export-options';
import { newChartFromText, pendingTableProject, tableProject } from './new-chart';
import { newProject, parseProject, serializeProject } from './project';
import { tableOf } from './spec-kind';
import { builtInTheme, CLARITY_SNAPSHOT } from './theme/built-in';
import { chartTheme, withTheme } from './theme/chart-theme';

const csv = 'year,revenue\n2024,120\n2025,150';
const broadsheet = builtInTheme('broadsheet');
if (!broadsheet) throw new Error('Missing Broadsheet');

describe('themes at chart creation', () => {
  it('applies Broadsheet to imported rows and pasted CSV', () => {
    const imported = importDelimited(csv);
    expect(tableProject(imported, broadsheet)).toEqual(
      withTheme(tableProject(imported), broadsheet),
    );
    const random = vi.spyOn(crypto, 'randomUUID');
    try {
      random
        .mockReturnValueOnce('00000000-0000-4000-8000-000000000001')
        .mockReturnValueOnce('00000000-0000-4000-8000-000000000002')
        .mockReturnValueOnce('00000000-0000-4000-8000-000000000001')
        .mockReturnValueOnce('00000000-0000-4000-8000-000000000002');
      expect(newChartFromText(csv, broadsheet)).toEqual(
        withTheme(newChartFromText(csv), broadsheet),
      );
    } finally {
      random.mockRestore();
    }
  });

  it('starts a table from data in the dark mode given with the theme', () => {
    const start = { ...broadsheet, darkMode: 'auto' as const };
    for (const project of [newChartFromText(csv, start), pendingTableProject('Later', start)])
      expect(project.theme).toEqual({
        ref: { id: 'broadsheet', name: 'Broadsheet' },
        darkMode: 'auto',
      });
  });

  it('keeps Clarity when no default is supplied', () => {
    for (const project of [tableProject(importDelimited(csv)), newChartFromText(csv)]) {
      expect(project.spec.theme).toEqual(CLARITY_SNAPSHOT);
      expect(project.spec.watermark).toBe(true);
      expect(chartTheme(project)).toEqual({ ref: { id: 'clarity', name: 'Clarity' } });
    }
  });

  it('preserves a pasted spec or project’s own theme instead of applying the default', () => {
    const spec = { ...revenueSpec, theme: { fonts: { family: 'Georgia' } } };
    const project = {
      ...newProject(spec),
      theme: { ref: { id: 'pasted', name: 'Pasted' }, darkMode: 'auto' },
    };
    expect(newChartFromText(JSON.stringify(spec), broadsheet)).toEqual(newProject(spec));
    expect(newChartFromText(serializeProject(project), broadsheet)).toEqual(project);
  });
});

describe('opening an OpenData chart result', () => {
  it('imports the chart result’s drawing rather than treating it as a project', () => {
    const spec = {
      mark: { type: 'line' },
      encoding: {
        x: { field: 'year', type: 'ordinal' },
        y: { field: 'median_income', type: 'quantitative' },
        color: { field: 'state', type: 'nominal' },
      },
      chrome: { title: 'Median household income', source: 'U.S. Census Bureau' },
    };
    const data = [
      { state: 'Maryland', year: 2019, median_income: 86738 },
      { state: 'Utah', year: 2019, median_income: 75780 },
    ];
    const result = JSON.stringify({ _view: 'chart', spec, data, rowCount: 2 });

    expect(newChartFromText(result)).toEqual(parseProject(JSON.stringify({ ...spec, data })));
  });
});

describe('a new table before anyone edits it', () => {
  it('shows every column on a phone when they fit, with one number of decimals per column', () => {
    const spec = tableOf(newChartFromText('State,Rate\nOhio,4.5\nUtah,3.125\nIowa,3').spec);
    expect(spec).toMatchObject({
      mobileLayout: 'scroll',
      columns: [
        { key: 'State', label: 'State', sortable: true, priority: 1 },
        { key: 'Rate', label: 'Rate', sortable: true, priority: 1, format: ',.2f' },
      ],
    });
  });

  it('shows the first two columns on a phone when they do not all fit', () => {
    const spec = tableOf(
      newChartFromText(
        'State,County,Households,Renters,Median rent\nIllinois,Cook,2086940,891234,1200',
      ).spec,
    );
    expect(spec?.mobileLayout).toBe('priority');
    expect(spec?.columns.map(({ key, priority }) => [key, priority])).toEqual([
      ['State', 1],
      ['County', 1],
      ['Households', 2],
      ['Renters', 2],
      ['Median rent', 2],
    ]);
  });

  it('measures the columns in the fonts of the theme it starts in', () => {
    const large = {
      ...broadsheet,
      config: { ...broadsheet.config, fonts: { sizes: { body: 60 } } },
    };
    const layouts = [broadsheet, large].map(
      (theme) => tableOf(newChartFromText('State,Rent\nIllinois,1200', theme).spec)?.mobileLayout,
    );
    expect(layouts).toEqual(['scroll', 'priority']);
  });

  it('opens a saved table with the layout and formats it was saved with', () => {
    const saved = newProject({
      type: 'table',
      data: [
        { State: 'Ohio', Rate: 4.5 },
        { State: 'Utah', Rate: 3.125 },
      ],
      mobileLayout: 'priority',
      columns: [{ key: 'State' }, { key: 'Rate' }],
    });
    expect(newChartFromText(serializeProject(saved))).toEqual(saved);
  });
});

describe('the placeholder chart a find-data search starts', () => {
  it('is a titled table with one identity-only row that saves, reopens and validates', () => {
    const project = pendingTableProject('HUD Fair Market Rents', broadsheet);

    expect(validateSpec(project.spec).errors).toEqual([]);
    expect(parseProject(serializeProject(project))).toEqual(project);
    expect(project.spec).toMatchObject({
      type: 'table',
      mobileLayout: 'priority',
      chrome: { title: 'HUD Fair Market Rents' },
      data: [{ _rowId: expect.any(String) }],
      columns: [],
    });
    expect(project.spec.data).toEqual([{ _rowId: expect.any(String) }]);
    expect(chartTheme(project)).toEqual({ ref: { id: 'broadsheet', name: 'Broadsheet' } });
  });
});

it('draws the units of imported numbers once and leaves plain and mixed readings alone', () => {
  const project = newChartFromText(
    'Branch,Rate,Sales,Cost,Ratio,Mixed\nEast,92%,$1200,€15,0.92,$12\nWest,88%,$1550,€20,0.88,£11',
  );
  const rows = [
    {
      Branch: 'East',
      Rate: 92,
      Sales: 1200,
      Cost: 15,
      Ratio: 0.92,
      Mixed: '$12',
      _rowId: expect.any(String),
    },
    {
      Branch: 'West',
      Rate: 88,
      Sales: 1550,
      Cost: 20,
      Ratio: 0.88,
      Mixed: '£11',
      _rowId: expect.any(String),
    },
  ];
  expect(project.source).toEqual(rows);
  expect(project.spec.data).toEqual(rows);
  const svg = renderStaticSVG(imageSpec(project.spec, DEFAULT_IMAGE_OPTIONS), {
    width: 1024,
    height: 400,
  });
  const text = Array.from(svg.matchAll(/<text[^>]*>(.*?)<\/text>/g), (match) =>
    match[1].replace(/<[^>]+>/g, ''),
  );
  expect(text.filter((label) => /[0-9]/.test(label))).toEqual([
    '92.0%',
    '$1,200',
    '15 €',
    '0.92',
    '$12',
    '88.0%',
    '$1,550',
    '20 €',
    '0.88',
    '£11',
  ]);
});
