/** A control's return trip includes the version saved while the setting was off. */
import { expect, test } from 'vitest';
import { LOADED_SETS } from '../../test/fixtures/map-geographies';
import { applyOk } from '../../test/fixtures/operation-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';
import { styledChart } from '../../test/generate/styled-charts';
import { recordOperation, undoHistory } from '../history';
import { parseProject, serializeProject } from '../project';
import { REFINE_CONTROLS, SETTING_NAMES } from './controls';

const choices = [
  ['dot', 'axis.swap', {}, 'Swap the axes', {}, 'Swap the axes'],
  [
    'line',
    'lines.setSeriesStyle',
    { ref: 'series:Acme', lineStyle: 'dotted' },
    'Dot the Acme line',
    { ref: 'series:Acme', lineStyle: 'dashed' },
    'Dash the Acme line',
  ],
  [
    'stacked-area',
    'colors.setPalette',
    { scheme: 'blue' },
    'Use the Blues palette',
    { scheme: 'green' },
    'Use the Greens palette',
  ],
  [
    'line',
    'axis.setShown',
    { axis: 'y', shown: false },
    'Hide the vertical axis',
    { axis: 'y', shown: true },
    'Show the vertical axis',
  ],
  [
    'line',
    'axis.setGrid',
    { axis: 'y', choice: 'off' },
    'Hide gridlines on the vertical axis',
    { axis: 'y', choice: 'on' },
    'Show gridlines on the vertical axis',
  ],
  [
    'line',
    'axis.setScaleType',
    { axis: 'y', type: 'log' },
    'Use a log scale on the vertical axis',
    { axis: 'y', type: 'linear' },
    'Use a linear scale on the vertical axis',
  ],
  [
    'line',
    'axis.setZeroBaseline',
    { axis: 'y', choice: 'true' },
    'Include zero on the vertical axis',
    { axis: 'y', choice: 'false' },
    'Fit the observations on the vertical axis',
  ],
  [
    'line',
    'labels.setEndpointLabels',
    { choice: 'off' },
    'Hide endpoint labels',
    { choice: 'on' },
    'Show endpoint labels',
  ],
  [
    'line',
    'legend.setShown',
    { choice: 'off' },
    'Hide the legend',
    { choice: 'on' },
    'Show the legend',
  ],
  [
    'line',
    'legend.setPosition',
    { position: 'bottom' },
    'Move the legend to the bottom',
    { position: 'top' },
    'Move the legend to the top',
  ],
  [
    'line',
    'lines.setPoints',
    { choice: 'none' },
    'Hide points on the lines',
    { choice: 'all' },
    'Show points on the lines',
  ],
  [
    'line',
    'lines.setInterpolation',
    { curve: 'step' },
    'Draw stepped lines',
    { curve: 'linear' },
    'Draw straight lines',
  ],
  [
    'bar',
    'labels.setDataLabels',
    { choice: 'none' },
    'Hide data labels',
    { choice: 'all' },
    'Show all data labels',
  ],
  [
    'bar',
    'labels.setHighlightedOnly',
    { on: true },
    'Label only highlighted bars',
    { on: false },
    'Label every bar',
  ],
  [
    'bar',
    'labels.setPlacement',
    { placement: 'outside' },
    'Place labels outside the bars',
    { placement: 'inside' },
    'Place labels inside the bars',
  ],
  [
    'bar',
    'colors.setByValue',
    { scheme: 'blue' },
    'Color the bars by value with the Blues palette',
    { scheme: null },
    'Stop coloring by value',
  ],
  [
    'bar',
    'colors.setHighlight',
    { values: [] },
    'Turn off highlight',
    { values: ['Acme'] },
    'Highlight Acme',
  ],
  [
    'bar',
    'sorting.setOrder',
    { axis: 'y', by: 'name', descending: false },
    'Sort the bars by name, A to Z',
    { axis: 'y', by: 'value', descending: true },
    'Sort the bars by value, largest first',
  ],
  [
    'stacked-bar',
    'mark.setStack',
    { choice: 'percent' },
    'Show bars as share of total',
    { choice: 'stacked' },
    'Stack the bars',
  ],
  [
    'stacked-area',
    'mark.setStack',
    { choice: 'percent' },
    'Show areas as share of total',
    { choice: 'stacked' },
    'Stack the areas',
  ],
] as const;

const mapChoices = [
  [
    'map.setZoom',
    { zoom: false },
    'Stop readers zooming the map',
    { zoom: true },
    'Let readers zoom the map',
  ],
  ['map.setKeys', { color: false }, 'Hide the legend', { color: true }, 'Show the legend'],
  [
    'map.setPalette',
    { scheme: 'green' },
    'Set the map palette to Greens',
    { scheme: 'blue' },
    'Set the map palette to Blues',
  ],
  [
    'map.setTooltip',
    { fields: [] },
    'Use the default map tooltip',
    { fields: ['rate'] },
    'Show rate in map tooltips',
  ],
  [
    'map.setColorScale',
    { mode: 'continuous' },
    'Color the map on a continuous scale',
    { mode: 'stepped' },
    'Color the map in 4 custom steps',
  ],
] as const;

// New controls need a return trip or a place among the direct edits below.
test('every switchable Refine control has a return trip', () => {
  const edits = [
    'axis.setAffixes',
    'axis.setFormat',
    'axis.setRange',
    'axis.setTickCount',
    'axis.setTickStep',
    'axis.setTitle',
    'bars.setSpacing',
    'colors.setHighlightColor',
    'colors.setSeriesColor',
    'colors.setSingleColor',
    'labels.setEndpointAffixes',
    'labels.setFormat',
    'lines.setWidth',
  ];
  expect(Object.keys(REFINE_CONTROLS).sort()).toEqual(
    [...new Set([...edits, ...choices.map((row) => row[1])])].sort(),
  );
  // Matching and measure changes need loaded boundaries and are tested in map-places and map-scale.
  expect(
    Object.keys(SETTING_NAMES)
      .filter((name) => name.startsWith('map.'))
      .sort(),
  ).toEqual(
    [
      ...mapChoices.map((row) => row[0]),
      'map.setMeasure',
      'map.setMatchColumns',
      'map.setGeography',
      'map.assignRegion',
      'map.ignorePlace',
      'map.setSymbols',
    ].sort(),
  );
});
const reopen = (project: Parameters<typeof serializeProject>[0]) =>
  parseProject(serializeProject(project));
function resetPosition(project: ReturnType<typeof styledChart>) {
  const reset = applyOk(project, 'social.reset', {
    targetId: 'builtin:instagram-portrait',
    field: 'note',
    annotationId: 'first',
  });
  expect(reset.label).toBe('Reset note position on Instagram portrait');
  return reset.project;
}

test.each(choices)(
  '%s reopens with every setting after trying %s',
  (kind, name, away, label, back, restore) => {
    const project = styledChart(kind);
    const start = reopen(name === 'mark.setStack' ? resetPosition(project) : project);
    const before = structuredClone(start);
    const changed = applyOk(start, name, away);
    expect(changed.label).toBe(label);
    expect(changed.notice).toBe(
      name === 'mark.setStack'
        ? 'Set aside until you leave Percent: line “Target”, note “First sale”.'
        : undefined,
    );
    expect(changed.project.spec).not.toEqual(before.spec);
    const restored = applyOk(reopen(changed.project), name, back);
    expect(restored.label).toBe(restore);
    expect(restored.notice).toBeUndefined();
    expect(reopen(restored.project)).toEqual(before);
  },
);

test('a newer choice of format while showing percentages wins', () => {
  const before = resetPosition(styledChart('stacked-bar'));
  const percent = applyOk(before, 'mark.setStack', { choice: 'percent' });
  const edited = applyOk(percent.project, 'axis.setFormat', { axis: 'x', format: '.1f' });
  expect(edited.label).toBe('Set the horizontal axis format to “.1f”');
  const back = applyOk(edited.project, 'mark.setStack', { choice: 'stacked' });
  expect(back.project.spec).toMatchObject({
    encoding: { x: { axis: { format: '.1f', title: 'Sales' } } },
  });
});

test.each([
  { x: { field: 'year', axis: 42 } },
  { format: { field: 'revenue', value: 12 } },
  { colors: { field: 'company', color: false } },
  { steps: { field: 'Rate', scale: { mode: 'stepped', method: 'custom', breaks: [5, 3] } } },
  { matches: { 'us-states': { columns: 12 } } },
])('refuses damaged saved control settings %j', (refineSettings) => {
  const text = JSON.stringify({
    ...JSON.parse(serializeProject(styledChart('line'))),
    refineSettings,
  });
  expect(() => parseProject(text)).toThrow('Invalid saved chart settings.');
});

test('currency returns even if the axis was hidden while leaving percent', () => {
  const start = reopen(resetPosition(styledChart('stacked-bar')));
  const percent = applyOk(start, 'mark.setStack', { choice: 'percent' });
  const off = applyOk(percent.project, 'axis.setShown', { axis: 'x', shown: false });
  const stacked = applyOk(reopen(off.project), 'mark.setStack', { choice: 'stacked' });
  const back = applyOk(stacked.project, 'axis.setShown', { axis: 'x', shown: true });
  expect(reopen(back.project)).toEqual(start);
});

test.each([
  ['columns.set', { role: 'groupBy', columns: ['region'] }, 'Group by region'],
  ['chartType.choose', { type: 'stacked-area' }, 'Change chart type to Stacked area'],
] as const)(
  'exploring the styled line with %s names the lost style and Undo restores everything',
  (name, input, label) => {
    const start = reopen(styledChart('line'));
    const before = structuredClone(start);
    const changed = applyOk(start, name, input);
    expect(changed.label).toBe(label);
    expect(changed.notice).toContain('Removes the line style for Acme.');
    const history = recordOperation(
      { past: [], present: start, future: [] },
      changed.project,
      changed.label,
    );
    expect(reopen(undoHistory(history).present)).toEqual(before);
  },
);

test.each(mapChoices)(
  'a map keeps its settings through %s and a reload',
  (name, away, label, back, restore) => {
    let start = refineProject('choropleth');
    start = applyOk(start, 'map.setZoom', { zoom: true }).project;
    start = applyOk(start, 'map.setTooltip', { fields: ['rate'] }).project;
    start = applyOk(start, 'map.setPalette', { scheme: 'blue' }).project;
    start = applyOk(start, 'map.setColorScale', {
      mode: 'stepped',
      method: 'custom',
      breaks: [3, 4, 5],
    }).project;
    const before = reopen(start);
    const edited = applyOk(start, name, away);
    expect(edited.label).toBe(label);
    expect(edited.notice).toBeUndefined();
    expect(reopen(edited.project)).not.toEqual(before);
    const restored = applyOk(reopen(edited.project), name, back);
    expect(restored.label).toBe(restore);
    expect(restored.notice).toBeUndefined();
    expect(reopen(restored.project)).toEqual(before);
  },
);

test('a symbol map reopens with its size, opacity and shape after trying a different shape', () => {
  const context = { geography: LOADED_SETS };
  const start = applyOk(
    refineProject('symbolMap'),
    'map.setSymbols',
    { shape: 'square', opacity: 0.6, radius: [4, 18] },
    context,
  );
  expect(start.label).toBe('Set symbol radius to 4 to 18 px');
  const before = reopen(start.project);
  const away = applyOk(before, 'map.setSymbols', { shape: 'diamond' }, context);
  expect(away.label).toBe('Draw symbols as diamonds');
  expect(away.notice).toBeUndefined();
  expect(reopen(away.project)).not.toEqual(before);
  const back = applyOk(reopen(away.project), 'map.setSymbols', { shape: 'square' }, context);
  expect(back.label).toBe('Draw symbols as squares');
  expect(back.notice).toBeUndefined();
  expect(reopen(back.project)).toEqual(before);
});
