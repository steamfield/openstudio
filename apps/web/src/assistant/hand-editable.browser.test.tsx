/** Checks that a change made by the assistant opens its editable control. */

import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { TOOL_SPECS } from '@openstudio/core/assistant/tool-specs/index';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { OperationCall, OperationName } from '@openstudio/core/operations/types';
import { newProject, prepareProject, type StudioProject } from '@openstudio/core/project';
import type { RecipeStep } from '@openstudio/core/recipe/types';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { rates, ratesTable } from '@openstudio/core/test/fixtures/phase-3-projects';
import { refineProject, singleLineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { afterEach, expect, test, vi } from 'vitest';
import { renderStudio } from '../test/studio';
import { forgetKey } from './keys/vault';

const notHandEditable: Partial<Record<OperationName, string>> = {};

const seedTypes: Partial<
  Record<
    OperationName,
    'bar' | 'line' | 'single' | 'point' | 'grouped-bar' | 'range' | 'column' | 'pie'
  >
> = {
  'chartType.choose': 'column',
  'chartType.applyFirstSuggestion': 'column',
  'axis.swap': 'point',
  'sorting.setOrder': 'column',
  'colors.setByValue': 'bar',
  'colors.setHighlightColor': 'bar',
  'colors.setSeriesColor': 'line',
  'colors.setPalette': 'line',
  'colors.setSingleColor': 'bar',
  'colors.setHighlight': 'line',
  'labels.setHighlightedOnly': 'bar',
  'labels.setDataLabels': 'bar',
  'labels.setFormat': 'pie',
  'labels.setPlacement': 'bar',
  'bars.setSpacing': 'bar',
  'mark.setStack': 'grouped-bar',
  'lines.setWidth': 'single',
  'axis.setTickCount': 'point',
  'axis.setIntervalEndpoint': 'range',
};

function mapSeed(): StudioProject {
  const spec = referencePatterns.find(({ id }) => id === 'map')?.spec;
  if (!spec || !('type' in spec) || spec.type !== 'map') throw new Error('Missing map sample.');
  return newProject({
    ...structuredClone(spec),
    data: [
      { Country: 'USA', Code: '840', Population: 100, GDP: 20 },
      { Country: 'CAN', Code: '124', Population: 50, GDP: 40 },
    ],
    encoding: {
      key: { field: 'Code', type: 'nominal' },
      color: { field: 'GDP', type: 'quantitative' },
    },
  });
}

function dataSeed(operation: OperationName): StudioProject {
  const project = newProject({
    type: 'table',
    columns: [{ key: 'Year' }, { key: 'Rate' }],
    data: [
      { Year: '2023', Rate: 10, Region: 'North', A: 1, B: 2, Total: 3, 'Internal note': 'one' },
      { Year: '2024', Rate: 20, Region: 'South', A: 4, B: 5, Total: 9, 'Internal note': 'two' },
    ],
  });
  const filterId = 'b28a11c1-eae5-41bc-a17a-a3be245b6011';
  const removeId = '9eb872f3-0855-40af-a1ef-ddf5aa8c5c8b';
  const filter: RecipeStep = {
    id: filterId,
    owner: 'data',
    kind: 'filter',
    match: 'all',
    conditions: [{ column: 'Region', op: 'equals', value: 'North' }],
  };
  if (operation === 'recipe.clearFilter') return prepareProject(project, [filter]);
  if (operation === 'recipe.removeStep')
    return prepareProject(project, [{ ...filter, id: removeId }]);
  if (operation === 'recipe.moveStep')
    return prepareProject(project, [
      {
        id: 'sort',
        owner: 'data',
        kind: 'sort',
        by: [{ column: 'Rate', direction: 'descending' }],
      },
      filter,
    ]);
  const call: OperationCall | null =
    operation === 'data.setColumnType'
      ? { name: 'data.setColumnType', input: { column: 'Rate', type: 'text' } }
      : operation === 'data.clearFilter'
        ? { name: 'data.setFilter', input: { column: 'Region', value: 'North' } }
        : operation === 'data.clearSummary'
          ? { name: 'data.setSummary', input: { groupby: ['Region'], field: 'Rate', op: 'mean' } }
          : null;
  if (!call) return project;
  const result = applyOperation(project, call, { now: () => 0, newId: () => 'seed' });
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

function multipleValuesSeed(): StudioProject {
  const project = newChartFromText(
    'year,revenue,Rate,Total\n2023-01-01,20,10,15\n2024-01-01,30,20,25',
  );
  const outcome = applyOperation(
    project,
    {
      name: 'chartType.choose',
      input: { type: 'line', assignment: { labels: ['year'], values: ['revenue'] } },
    },
    { now: () => 0, newId: () => 'seed' },
  );
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.project;
}

function noteSeed(operation: OperationName): StudioProject {
  const project = newProject(structuredClone(rates));
  if (operation !== 'annotation.remove' && operation !== 'annotation.update') return project;
  const outcome = applyOperation(
    project,
    {
      name: 'annotation.add',
      input: { draft: { kind: 'text', axis: 'x', x: '2023', y: '10', text: 'Old note' } },
    },
    { now: () => 0, newId: () => 'note-1' },
  );
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.project;
}

function seed(operation: OperationName): StudioProject {
  const type = seedTypes[operation] ?? 'line';
  const lineRows =
    'year,company,revenue,region,Region,Year\n2023-01-01,Acme,20,North,North,2023-01-01\n2023-01-01,Other,30,South,South,2023-01-01\n2024-01-01,Acme,25,North,North,2024-01-01\n2024-01-01,Other,35,South,South,2024-01-01';
  const columnRows = 'company,region,revenue,profit\nOther,North,20,5\nAcme,South,30,8';
  const rangeRows =
    'company,region,revenue,profit,Upper\nAcme,North,20,25,30\nOther,South,30,35,40';
  let project =
    operation === 'columns.set'
      ? multipleValuesSeed()
      : operation.startsWith('annotation.') || operation === 'tooltip.set'
        ? noteSeed(operation)
        : operation.startsWith('data.') || operation.startsWith('recipe.')
          ? dataSeed(operation)
          : operation.startsWith('map.')
            ? mapSeed()
            : operation.startsWith('table.') || operation.startsWith('tableColumn.')
              ? newProject(
                  operation === 'table.showColumn'
                    ? { ...structuredClone(ratesTable), columns: [ratesTable.columns[0]] }
                    : structuredClone(ratesTable),
                )
              : type === 'single'
                ? singleLineProject()
                : refineProject(
                    type,
                    type === 'line'
                      ? lineRows
                      : type === 'range'
                        ? rangeRows
                        : type === 'column'
                          ? columnRows
                          : undefined,
                  );
  const setup: OperationCall | null =
    operation === 'colors.setHighlightColor' || operation === 'labels.setHighlightedOnly'
      ? { name: 'colors.setHighlight', input: { values: ['Acme'] } }
      : operation === 'labels.setDataLabels'
        ? { name: 'labels.setDataLabels', input: { choice: 'none' } }
        : operation === 'text.setSourceLink'
          ? { name: 'text.set', input: { key: 'source', text: 'Example source' } }
          : operation === 'theme.setDarkMode'
            ? { name: 'theme.setDarkMode', input: { mode: 'force' } }
            : operation === 'lines.setPoints'
              ? { name: 'lines.setPoints', input: { choice: 'all' } }
              : null;
  if (setup) {
    const outcome = applyOperation(project, setup, { now: () => 0, newId: () => 'seed' });
    if (!outcome.ok) throw new Error(outcome.message);
    project = outcome.project;
  }
  return project;
}

type Check = {
  role:
    | 'absent'
    | 'row'
    | 'text'
    | 'textbox'
    | 'checkbox'
    | 'switch'
    | 'radio'
    | 'combobox'
    | 'slider'
    | 'button';
  name: string;
  value: string | boolean;
  group?: string;
};
const checks: Partial<Record<OperationName, Check[]>> = {
  'table.showColumn': [{ role: 'checkbox', name: 'Show Rate', value: true }],
  'tableColumn.hide': [{ role: 'checkbox', name: 'Show Rate', value: false }],
  'tableColumn.move': [],
  'tableColumn.moveEarlier': [],
  'chartType.choose': [{ role: 'row', name: 'Bar', group: 'Bars', value: true }],
  'chartType.applyFirstSuggestion': [{ role: 'row', name: 'Bar', group: 'Bars', value: true }],
  'columns.set': [{ role: 'button', name: 'Rate, Total Values', value: 'Rate, Total' }],
  'columns.setSmallMultiples': [{ role: 'switch', name: 'Small multiples', value: true }],
  'axis.setField': [{ role: 'button', name: 'Year Labels', value: 'Year' }],
  'mark.setSmallMultiples': [{ role: 'button', name: 'Region Group by', value: 'Region' }],
  'axis.swap': [
    {
      role: 'text',
      name: 'profit is across and revenue is up. Swapping exchanges X and Y in Columns.',
      value: '',
    },
  ],
  'sorting.setOrder': [{ role: 'radio', name: 'By hand', group: 'Column order', value: true }],
  'annotation.add': [{ role: 'textbox', name: 'Text', value: 'Peak' }],
  'annotation.update': [
    { role: 'textbox', name: 'Text', value: 'Peak' },
    { role: 'textbox', name: 'Anchor Year', value: '2024' },
    { role: 'checkbox', name: 'Draw a connector to the anchor', value: false },
  ],
  'annotation.remove': [{ role: 'text', name: 'No notes yet.', value: '' }],
  'tooltip.set': [
    { role: 'textbox', name: 'Rate label in the tooltip', value: 'Rate (%)' },
    { role: 'textbox', name: 'Rate format in the tooltip', value: '.1f' },
  ],
  'data.setColumnType': [
    { role: 'button', name: 'Rate column, Number. Open column menu', value: 'Rate' },
  ],
  'data.setFilter': [
    { role: 'button', name: 'Region Filter field', value: 'Region' },
    { role: 'button', name: 'North Keep value', value: 'North' },
  ],
  'data.clearFilter': [{ role: 'button', name: 'All rows Filter field', value: 'All rows' }],
  'data.setSummary': [
    { role: 'button', name: 'Mean Summary', value: 'Mean' },
    { role: 'button', name: 'Rate Summarize field', value: 'Rate' },
  ],
  'data.clearSummary': [
    {
      role: 'button',
      name: 'Keep individual observations Summary',
      value: 'Keep individual observations',
    },
  ],
  'data.renameColumn': [
    { role: 'button', name: 'Rate (%) column, Number. Open column menu', value: 'Rate (%)' },
  ],
  'data.setColumnHidden': [
    { role: 'absent', name: 'Internal note column, Text. Open column menu', value: '' },
  ],
  'recipe.setFilter': [{ role: 'text', name: 'Filtered: Rate ≥ 10', value: 'Filtered: Rate ≥ 10' }],
  'recipe.clearFilter': [
    {
      role: 'text',
      name: 'Nothing has been changed. Stacking, filtering or sorting adds a step here that you can remove. The source rows are never changed.',
      value: '',
    },
  ],
  'recipe.stack': [{ role: 'text', name: 'Stacked 2 columns into Series / Value', value: '' }],
  'recipe.setSort': [{ role: 'text', name: 'Sorted: Rate, largest first', value: '' }],
  'recipe.removeStep': [
    {
      role: 'text',
      name: 'Nothing has been changed. Stacking, filtering or sorting adds a step here that you can remove. The source rows are never changed.',
      value: '',
    },
  ],
  'recipe.moveStep': [{ role: 'text', name: 'Filtered: Region = North', value: '' }],
  'map.setPlaceIdentifier': [
    { role: 'button', name: 'Country Place identifier', value: 'Country' },
  ],
  'map.setFeatureIdentifier': [{ role: 'textbox', name: 'Feature identifier', value: 'iso_a3' }],
  'map.setMeasure': [{ role: 'button', name: 'Population Map measure', value: 'Population' }],
  'map.setFormat': [
    { role: 'button', name: 'Custom · ,.1f Number format', value: 'Custom · ,.1f' },
  ],
  'map.setPalette': [{ role: 'button', name: 'blue Map palette', value: 'blue' }],
  'map.setZoom': [{ role: 'checkbox', name: 'Allow reader zoom & pan', value: true }],
  'table.setSearch': [{ role: 'checkbox', name: 'Let readers search', value: true }],
  'table.setRowsPerPage': [{ role: 'button', name: '25 Rows per page', value: '25' }],
  'table.setPhoneLayout': [
    {
      role: 'button',
      name: 'Priority columns + details Phone layout',
      value: 'Priority columns + details',
    },
  ],
  'table.setSort': [
    { role: 'button', name: 'Rate Default sort', value: 'Rate' },
    { role: 'radio', name: 'Descending', value: true },
  ],
  'table.setStickyFirstColumn': [{ role: 'checkbox', name: 'Sticky first column', value: true }],
  'table.setTotalRow': [{ role: 'checkbox', name: 'Totals row', value: true }],
  'tableColumn.setHeading': [{ role: 'textbox', name: 'Column heading', value: 'Rate (%)' }],
  'tableColumn.setPriority': [
    {
      role: 'button',
      name: 'Essential · always visible Mobile priority',
      value: 'Essential · always visible',
    },
  ],
  'tableColumn.setSortable': [{ role: 'checkbox', name: 'Allow sorting', value: true }],
  'tableColumn.setFormat': [
    { role: 'button', name: 'Custom · ,.1f Number format', value: 'Custom · ,.1f' },
  ],
  'tableColumn.setCellVisualization': [{ role: 'button', name: 'Bar Show as', value: 'Bar' }],
  'tableColumn.setAlign': [{ role: 'radio', name: 'Right', group: 'Alignment', value: true }],
  'tableColumn.setWidth': [{ role: 'textbox', name: 'Width', value: '160' }],
  'document.rename': [
    { role: 'button', name: 'Annual revenue, document menu', value: 'Annual revenue' },
  ],
  'text.set': [{ role: 'textbox', name: 'Title', value: 'Annual revenue' }],
  'text.setAltText': [{ role: 'textbox', name: 'Alt text', value: 'Revenue rose each year.' }],
  'text.setSourceLink': [
    { role: 'textbox', name: 'Source link', value: 'https://example.org/data' },
  ],
  'layout.setMotion': [
    {
      role: 'button',
      name: 'Fluid · continuous, bounded Motion',
      value: 'Fluid · continuous, bounded',
    },
  ],
  'layout.setWatermark': [{ role: 'switch', name: 'Include OpenChart attribution', value: true }],
  'theme.setDarkMode': [
    { role: 'radio', name: 'Reader’s device', group: 'Dark mode', value: true },
  ],
  'axis.setIntervalEndpoint': [{ role: 'button', name: 'Upper End', value: 'Upper' }],
  'colors.setField': [{ role: 'button', name: 'Region Group by', value: 'Region' }],
  'axis.setTitle': [{ role: 'textbox', name: 'Y axis title', value: 'Revenue ($)' }],
  'axis.setShown': [
    { role: 'checkbox', name: 'Show axis', group: 'Horizontal axis', value: false },
  ],
  'axis.setFormat': [
    { role: 'textbox', name: 'Decimals', group: 'Vertical axis', value: '1' },
    { role: 'checkbox', name: 'Thousands separator', group: 'Vertical axis', value: true },
  ],
  'axis.setZeroBaseline': [
    {
      role: 'button',
      name: 'Include zero Zero baseline',
      group: 'Vertical axis',
      value: 'Include zero',
    },
  ],
  'axis.setScaleType': [
    { role: 'checkbox', name: 'Log scale', group: 'Vertical axis', value: true },
  ],
  'axis.setTickStep': [
    { role: 'textbox', name: 'Tick interval', group: 'Vertical axis', value: '0.5' },
  ],
  'axis.setRange': [
    { role: 'textbox', name: 'Range minimum', value: '0' },
    { role: 'textbox', name: 'Range maximum', value: '100' },
  ],
  'axis.setTickCount': [
    { role: 'textbox', name: 'Number of ticks', group: 'Horizontal axis', value: '2' },
  ],
  'axis.setGrid': [{ role: 'radio', name: 'Off', group: 'Horizontal axis', value: true }],
  'axis.setAffixes': [
    { role: 'textbox', name: 'Axis prefix', value: '$' },
    { role: 'textbox', name: 'Axis suffix', value: ' million' },
  ],
  'labels.setEndpointLabels': [{ role: 'button', name: 'Shown Endpoint labels', value: 'Shown' }],
  'labels.setEndpointAffixes': [
    { role: 'textbox', name: 'Endpoint prefix', value: '$' },
    { role: 'textbox', name: 'Endpoint suffix', value: ' million' },
  ],
  'labels.setDataLabels': [{ role: 'switch', name: 'Show values', value: true }],
  'labels.setFormat': [
    { role: 'button', name: 'Custom · ,.1f Label format', value: 'Custom · ,.1f' },
    { role: 'textbox', name: 'Prefix', value: '$' },
    { role: 'textbox', name: 'Suffix', value: ' million' },
  ],
  'labels.setPlacement': [{ role: 'radio', name: 'Inside', value: true }],
  'labels.setHighlightedOnly': [
    { role: 'checkbox', name: 'Label highlighted bars only', value: true },
  ],
  'legend.setPosition': [{ role: 'radio', name: 'Inline', value: true }],
  'legend.setShown': [{ role: 'radio', name: 'Hidden', value: true }],
  'lines.setInterpolation': [{ role: 'radio', name: 'Steps', value: true }],
  'lines.setPoints': [{ role: 'radio', name: 'None', value: true }],
  'lines.setWidth': [{ role: 'textbox', name: 'Line width', value: '0.5' }],
  'lines.setSeriesStyle': [
    { role: 'radio', name: 'Dashed', group: 'Acme line style', value: true },
  ],
  'bars.setSpacing': [{ role: 'slider', name: 'Bar spacing', value: '0' }],
  'mark.setStack': [{ role: 'radio', name: 'Stacked', value: true }],
  'colors.setByValue': [
    { role: 'radio', name: 'Value', group: 'Color by', value: true },
    { role: 'button', name: 'Blues Value palette', value: 'Blues' },
  ],
  'colors.setHighlightColor': [{ role: 'textbox', name: 'Highlight color', value: '#ff8800' }],
  'colors.setSeriesColor': [{ role: 'textbox', name: 'Acme color', value: '#aabbcc' }],
  'colors.setPalette': [{ role: 'button', name: 'Blues Palette', value: 'Blues' }],
  'colors.setSingleColor': [{ role: 'textbox', name: 'Bar color', value: '#0099ff' }],
  'colors.setHighlight': [
    { role: 'checkbox', name: 'Highlight Acme', value: true },
    { role: 'checkbox', name: 'Highlight Other', value: true },
  ],
};

afterEach(async () => {
  await forgetKey('custom');
  vi.restoreAllMocks();
});

async function reply(tool: ReturnType<typeof assistantTools>[number], project: StudioProject) {
  const example = TOOL_SPECS[tool.operation]?.examples.accepted[0];
  if (!example) throw new Error(`Missing accepted example for ${tool.operation}.`);
  const first = title.exchanges[0];
  const frames = first.events.map(({ frame }) =>
    frame
      .replace('text_set', tool.name)
      .replace(
        JSON.stringify(JSON.stringify({ key: 'title', text: 'Assistant title' })),
        JSON.stringify(JSON.stringify(example)),
      ),
  );
  const responses = [
    () => sseResponse(frames, first.status),
    () => sseResponse(title.exchanges[1].events.map(({ frame }) => frame)),
  ];
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('http://localhost:11434/')) return original(input, init);
    if (request.method === 'GET') return Response.json({ data: [{ id: 'test-model' }] });
    const next = responses.shift();
    if (!next) throw new Error('Missing recorded response.');
    return next();
  });
  const studio = await renderStudio({ project, viewport: { width: 1440, height: 900 } });
  await beforeChange(studio, tool.operation);
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await studio
    .getByRole('textbox', { name: 'Base URL', exact: true })
    .fill('http://localhost:11434/v1');
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  await request.fill('Make the change');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  const change = studio
    .getByRole('list', { name: 'What changed', exact: true })
    .getByRole('button');
  await expect.element(change).toBeVisible();
  if (tool.operation !== 'document.rename') {
    const other =
      tool.operation.startsWith('layout.') || tool.operation.startsWith('theme.')
        ? 'Annotate'
        : 'Layout';
    await studio.getByRole('tab', { name: other, exact: true }).click();
  }
  await change.click();
  return studio;
}

type Studio = Awaited<ReturnType<typeof renderStudio>>;

async function beforeChange(studio: Studio, operation: OperationName) {
  if (operation === 'table.showColumn' || operation === 'tableColumn.hide') {
    const checkbox = studio.getByRole('checkbox', { name: 'Show Rate', exact: true });
    if (operation === 'table.showColumn') await expect.element(checkbox).not.toBeChecked();
    else await expect.element(checkbox).toBeChecked();
    return;
  }
  if (operation === 'tableColumn.move' || operation === 'tableColumn.moveEarlier') {
    const rows = studio.getByRole('grid', { name: 'Columns', exact: true }).getByRole('row');
    await expect.element(rows.nth(0)).toHaveAccessibleName('Year');
    await expect.element(rows.nth(1)).toHaveAccessibleName('Rate');
    return;
  }
  if (operation === 'axis.swap') {
    await expect
      .element(
        studio.getByText(
          'revenue is across and profit is up. Swapping exchanges X and Y in Columns.',
          { exact: true },
        ),
      )
      .toBeVisible();
    return;
  }
  if (operation === 'sorting.setOrder') {
    const rows = studio
      .getByRole('grid', { name: 'Column order, left first', exact: true })
      .getByRole('row');
    await expect.element(rows.nth(0)).toHaveAccessibleName('Other');
    await expect.element(rows.nth(1)).toHaveAccessibleName('Acme');
    return;
  }
  if (operation === 'annotation.remove') {
    await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
    await expect
      .element(studio.getByRole('button', { name: 'Remove Old note', exact: true }))
      .toBeVisible();
    return;
  }
  if (
    ![
      'data.setColumnHidden',
      'data.clearFilter',
      'data.clearSummary',
      'recipe.clearFilter',
      'recipe.removeStep',
      'recipe.moveStep',
    ].includes(operation)
  )
    return;
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  if (operation === 'data.setColumnHidden')
    await expect
      .element(
        studio.getByRole('button', {
          name: 'Internal note column, Text. Open column menu',
          exact: true,
        }),
      )
      .toBeVisible();
  if (operation === 'data.clearFilter')
    await expect
      .element(studio.getByRole('button', { name: 'North Keep value', exact: true }))
      .toBeVisible();
  if (operation === 'data.clearSummary')
    await expect
      .element(studio.getByRole('button', { name: 'Mean Summary', exact: true }))
      .toBeVisible();
  if (operation.startsWith('recipe.'))
    await expect
      .element(studio.getByText('Filtered: Region = North', { exact: true }))
      .toBeVisible();
  if (operation === 'recipe.moveStep') {
    const steps = studio
      .getByRole('list', { name: 'Recipe steps', exact: true })
      .getByRole('listitem');
    await expect
      .element(steps.nth(0).getByText('Sorted: Rate, largest first', { exact: true }))
      .toBeVisible();
    await expect
      .element(steps.nth(1).getByText('Filtered: Region = North', { exact: true }))
      .toBeVisible();
  }
  await studio.getByRole('link', { name: 'Visualize', exact: true }).click();
}

const tools = assistantTools();
test('the exception list and control cases cover exactly the exposed tools', () => {
  expect(Object.keys(notHandEditable).concat(Object.keys(checks)).sort()).toEqual(
    tools.map(({ operation }) => operation).sort(),
  );
});

test.each(tools)('$operation', async (tool) => {
  const project = seed(tool.operation);
  if (notHandEditable[tool.operation]) {
    expect(notHandEditable[tool.operation]).toBeTruthy();
    return;
  }
  const expected = checks[tool.operation];
  if (!expected) throw new Error(`No control specified for ${tool.operation}.`);
  const studio = await reply(tool, project);
  if (tool.operation.startsWith('data.') || tool.operation.startsWith('recipe.')) {
    const data = studio.getByRole('region', { name: 'Data', exact: true });
    await expect.poll(() => data.elements().length, { timeout: 5_000 }).toBe(1);
    await expect.element(data).toBeVisible();
  }
  if (tool.operation === 'tableColumn.move' || tool.operation === 'tableColumn.moveEarlier') {
    const grid = studio.getByRole('grid', { name: 'Columns', exact: true });
    await expect.poll(() => grid.elements().length, { timeout: 5_000 }).toBe(1);
    const rows = grid.getByRole('row');
    await expect.element(rows.nth(0)).toHaveAccessibleName('Rate');
    await expect.element(rows.nth(1)).toHaveAccessibleName('Year');
  }
  if (tool.operation === 'sorting.setOrder') {
    const grid = studio.getByRole('grid', { name: 'Column order, left first', exact: true });
    await expect.poll(() => grid.elements().length, { timeout: 5_000 }).toBe(1);
    const rows = grid.getByRole('row');
    await expect.element(rows.nth(0)).toHaveAccessibleName('Acme');
    await expect.element(rows.nth(1)).toHaveAccessibleName('Other');
  }
  if (tool.operation === 'recipe.moveStep') {
    const steps = studio
      .getByRole('list', { name: 'Recipe steps', exact: true })
      .getByRole('listitem');
    await expect
      .element(steps.nth(0).getByText('Filtered: Region = North', { exact: true }))
      .toBeVisible();
    await expect
      .element(steps.nth(1).getByText('Sorted: Rate, largest first', { exact: true }))
      .toBeVisible();
  }
  for (const check of expected) {
    if (check.role === 'absent') {
      await expect
        .element(studio.getByRole('button', { name: check.name, exact: true }))
        .not.toBeInTheDocument();
      continue;
    }
    if (check.role === 'text') {
      const content = studio.getByText(check.name, { exact: true });
      await expect.poll(() => content.elements().length, { timeout: 5_000 }).toBe(1);
      await expect.element(content).toBeVisible();
      continue;
    }
    const scope = check.group
      ? studio.getByRole(
          check.group === 'Bars'
            ? 'grid'
            : check.group === 'Color by' ||
                check.group === 'Acme line style' ||
                check.group === 'Dark mode' ||
                check.group === 'Alignment' ||
                check.group === 'Column order'
              ? 'radiogroup'
              : 'group',
          { name: new RegExp(`^${check.group}`) },
        )
      : studio;
    const control = scope.getByRole(check.role, { name: check.name, exact: true });
    await expect.poll(() => control.elements().length, { timeout: 5_000 }).toBe(1);
    if (check.role === 'row') {
      await expect.element(control).toHaveAttribute('aria-selected', 'true');
    } else if (typeof check.value === 'boolean') {
      if (check.value) await expect.element(control).toBeChecked();
      else await expect.element(control).not.toBeChecked();
    } else if (check.role === 'combobox' || check.role === 'button')
      await expect.element(control).toHaveTextContent(check.value);
    else await expect.element(control).toHaveValue(check.value);
  }
});
