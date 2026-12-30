/** Color transitions through the operation interface. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { applyOk, expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';
import { pastedProject } from '../../test/generate/projects';
import { dataTable } from '../../test/generate/tables-custom';
import { deriveChartType } from '../chart-type';
import { type StudioProject, updateSpec } from '../project';
import { COLOR_CONTROLS, colorModeOf, highlightOf, paletteOf } from '../refine/color-controls';
import { LEGEND_LABEL_CONTROLS } from '../refine/legend-label-controls';
import { chartOf } from '../spec-kind';
import { operations } from './registry';

function chart(project: StudioProject): ChartSpec {
  const spec = chartOf(project.spec);
  if (!spec) throw new Error('Expected a chart');
  return structuredClone(spec);
}

function colored(
  project: StudioProject,
  color: ChartSpec['encoding']['color'],
  names?: string[],
): StudioProject {
  const spec = chart(project);
  spec.encoding.color = color;
  const expected = updateSpec(project, spec);
  if (names)
    expected.refineSettings = { ...expected.refineSettings, picked: { field: 'company', names } };
  return expected;
}

const line = refineProject('line');

const bar = refineProject('bar');

const authored = colored(line, {
  field: 'company',
  type: 'nominal',
  scale: { domain: ['Acme', 'Beta'], range: ['#123456', '#654321'], scheme: 'green' },
});

function refusal(
  project: StudioProject,
  name: `${string}.${string}`,
  input: unknown,
  message: string,
) {
  expect(run(project, name, input)).toEqual({ ok: false, reason: 'refused', message });
}

function temporalColumn() {
  const result = run(
    pastedProject(
      dataTable([
        { date: '2023-01-01', value: '20' },
        { date: '2024-01-01', value: '30' },
      ]),
    ),
    'chartType.choose',
    {
      type: 'column',
      assignment: { labels: ['date'], values: ['value'] },
    },
  );
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

describe('palette and single color', () => {
  it('sets a palette, keeping the authored domain and removing range', () => {
    expectEdit(
      authored,
      { name: 'colors.setPalette', input: { scheme: 'blue' } },
      colored(authored, {
        field: 'company',
        type: 'nominal',
        scale: { domain: ['Acme', 'Beta'], scheme: 'blue' },
      }),
      'Use the Blues palette',
    );
  });
  it('keeps highlight when applying a palette', () => {
    const start = colored(line, { field: 'company', type: 'nominal', highlight: ['Acme'] });
    expectEdit(
      start,
      { name: 'colors.setPalette', input: { scheme: 'blue' } },
      colored(start, {
        field: 'company',
        type: 'nominal',
        scale: { scheme: 'blue' },
        highlight: ['Acme'],
      }),
      'Use the Blues palette',
    );
  });
  it('removes scheme and range to use the theme palette', () => {
    expectEdit(
      authored,
      { name: 'colors.setPalette', input: { scheme: null } },
      colored(authored, { field: 'company', type: 'nominal', scale: { domain: ['Acme', 'Beta'] } }),
      'Use the theme palette',
    );
  });
  it('rejects an unknown palette', () =>
    expectBadInput(line, 'colors.setPalette', { scheme: 'neon' }, 'scheme'));
  it('requires a color field for palettes', () =>
    refusal(
      bar,
      'colors.setPalette',
      { scheme: 'blue' },
      'This chart has one color. Color the bars by category first.',
    ));
  it('sets one color and removes mark paint while keeping other mark keys', () => {
    const spec = chart(bar);
    spec.mark = { type: 'bar', fill: '#ff0000', opacity: 0.7 };
    const start = updateSpec(bar, spec);
    const expected = chart(start);
    expected.mark = { type: 'bar', opacity: 0.7, fill: '#1b7fa3' };
    delete expected.encoding.color;
    expectEdit(
      start,
      { name: 'colors.setSingleColor', input: { color: '#1B7FA3' } },
      updateSpec(start, expected),
      'Use one color, #1b7fa3',
    );
  });
  it('refuses one color on series charts', () =>
    refusal(
      line,
      'colors.setSingleColor',
      { color: '#1b7fa3' },
      'One color would merge the series. Use Highlight, or remove Group by in Columns.',
    ));
  it('requires a hex color', () =>
    expectBadInput(bar, 'colors.setSingleColor', { color: 'blue' }, 'color'));
});

describe('highlight', () => {
  it('replaces a value scale with a category highlight', () => {
    const start = applyOk(bar, 'colors.setByValue', { scheme: 'blue' }).project;
    expectEdit(
      start,
      { name: 'colors.setHighlight', input: { values: ['Beta'] } },
      colored(start, { field: 'company', type: 'nominal', legend: null, highlight: ['Beta'] }),
      'Highlight Beta',
    );
    refusal(
      start,
      'colors.setHighlight',
      { values: ['Zeta'] },
      'There is no Zeta bar in this chart.',
    );
  });

  it('keeps a requested light palette color in dark mode', () => {
    const input = { values: ['Acme'], color: '#005f9a' };
    const result = applyOk(bar, 'colors.setHighlight', input);
    expect(result.label).toBe('Highlight Acme in #005f9a');
    const { marks } = compileChart(chart(result.project), {
      width: 768,
      height: 500,
      onWarn: () => {},
      darkMode: true,
    });
    expect(marks.map((mark) => ('fill' in mark ? mark.fill : undefined))).toEqual([
      '#005f9a',
      '#52525b',
      '#52525b',
    ]);
  });

  it('paints every highlighted bar in the requested color in both themes', () => {
    const input = { values: ['Acme', 'Beta'], color: '#F80' };
    const result = applyOk(bar, 'colors.setHighlight', input);
    expect(result).toEqual({
      ok: true,
      label: 'Highlight 2 bars in #ff8800',
      project: colored(
        bar,
        {
          field: 'company',
          type: 'nominal',
          legend: null,
          highlight: input.values,
          scale: { domain: ['Acme', 'Beta', 'Core'], range: ['#ff8800', '#ff8800', '#00a282'] },
        },
        ['Acme', 'Beta'],
      ),
    });
    const spec = chart(result.project);
    expect(COLOR_CONTROLS['colors.setHighlight'].read(spec, input)).toEqual({
      values: input.values,
      color: '#ff8800',
    });
    for (const darkMode of [false, true]) {
      const { marks } = compileChart(structuredClone(spec), {
        width: 768,
        height: 500,
        onWarn: () => {},
        darkMode,
      });
      expect(marks.map((mark) => ('fill' in mark ? mark.fill : undefined))).toEqual([
        '#ff8800',
        '#ff8800',
        darkMode ? '#52525b' : '#d4d4d8',
      ]);
    }
  });

  it.each([
    [{ values: [], color: '#ff8800' }, 'Omit “color” when turning off highlight.'],
    [
      { values: ['Acme'], color: 'orange' },
      '“color” must be a hex color: # followed by three or six hex digits.',
    ],
    [{ values: ['Acme'], color: null }, '“color” must be text.'],
  ])('rejects invalid highlight color input %j', (input, message) => {
    expect(run(bar, 'colors.setHighlight', input)).toEqual({ ok: false, reason: 'input', message });
  });

  it.each([
    [['Acme'], 'Highlight Acme'],
    [['Acme', 'Beta'], 'Highlight 2 series'],
  ] as const)('highlights %j and keeps palette overrides', (values, label) => {
    expectEdit(
      authored,
      { name: 'colors.setHighlight', input: { values } },
      colored(authored, {
        field: 'company',
        type: 'nominal',
        scale: { domain: ['Acme', 'Beta'], range: ['#123456', '#654321'], scheme: 'green' },
        highlight: [...values],
      }),
      label,
    );
  });
  it('clears only highlight for an empty list', () => {
    const start = colored(line, {
      field: 'company',
      type: 'nominal',
      highlight: ['Acme'],
      scale: { scheme: 'blue' },
    });
    expectEdit(
      start,
      { name: 'colors.setHighlight', input: { values: [] } },
      colored(start, { field: 'company', type: 'nominal', scale: { scheme: 'blue' } }),
      'Turn off highlight',
    );
  });
  it('adds a category color field without changing the derived bar type', () => {
    const next = colored(bar, {
      field: 'company',
      type: 'nominal',
      legend: null,
      highlight: ['Beta'],
    });
    expectEdit(
      bar,
      { name: 'colors.setHighlight', input: { values: ['Beta'] } },
      next,
      'Highlight Beta',
    );
    expect(deriveChartType(next.spec)).toBe('bar');
  });
  it.each([
    ['bar', 'bars'],
    ['column', 'columns'],
  ] as const)('names multiple %s highlights', (type, noun) => {
    const start = refineProject(type);
    expectEdit(
      start,
      { name: 'colors.setHighlight', input: { values: ['Acme', 'Beta'] } },
      colored(start, {
        field: 'company',
        type: 'nominal',
        legend: null,
        highlight: ['Acme', 'Beta'],
      }),
      `Highlight 2 ${noun}`,
    );
  });
  it.each([
    ['line', 'series'],
    ['bar', 'bar'],
  ] as const)('refuses unknown %s names', (type, noun) =>
    refusal(
      refineProject(type),
      'colors.setHighlight',
      { values: ['Zeta'] },
      `There is no Zeta ${noun} in this chart.`,
    ),
  );
  it('requires a series or categorical category field', () => {
    const start = refineProject('point');
    const spec = chart(start);
    delete spec.encoding.color;
    refusal(
      updateSpec(start, spec),
      'colors.setHighlight',
      { values: ['North'] },
      'Highlight needs series or categories. Choose a Group by column in Chart type first.',
    );
  });
});

describe('per-category colors and guards', () => {
  it.each(['bar', 'column'] as const)(
    'colors a %s category using the compiled palette for others',
    (type) => {
      const start = refineProject(type);
      expectEdit(
        start,
        { name: 'colors.setSeriesColor', input: { ref: 'series:Acme', color: '#d9622b' } },
        colored(
          start,
          {
            field: 'company',
            type: 'nominal',
            legend: null,
            scale: { domain: ['Acme', 'Beta', 'Core'], range: ['#d9622b', '#be0600', '#00a282'] },
          },
          ['Acme'],
        ),
        `Set the Acme ${type} color to #d9622b`,
      );
    },
  );
  it('keeps series wording on a line', () => {
    expectEdit(
      line,
      { name: 'colors.setSeriesColor', input: { ref: 'series:Acme', color: '#c0392b' } },
      colored(
        line,
        {
          field: 'company',
          type: 'nominal',
          scale: { domain: ['Acme', 'Beta'], range: ['#c0392b', '#960000'] },
        },
        ['Acme'],
      ),
      'Set the Acme series color to #c0392b',
    );
  });
  it.each([
    [
      'pie',
      'colors.setSingleColor',
      { color: '#1b7fa3' },
      'One color does not apply to a pie chart.',
    ],
    [
      'range',
      'colors.setPalette',
      { scheme: 'blue' },
      'Palette choice does not apply to a range chart.',
    ],
    [
      'histogram',
      'colors.setHighlight',
      { values: ['Acme'] },
      'Highlight does not apply to a histogram.',
    ],
  ] as const)('guards %s / %s', (type, name, input, message) =>
    refusal(refineProject(type), name, input, message),
  );
});

describe('color readers', () => {
  it('distinguishes single, category, series and highlighted colors', () => {
    expect(colorModeOf(chart(bar))).toBe('single');
    expect(
      colorModeOf(chart(colored(bar, { field: 'company', type: 'nominal', legend: null }))),
    ).toBe('category');
    expect(colorModeOf(chart(line))).toBe('series');
    expect(
      colorModeOf(chart(colored(line, { field: 'company', type: 'nominal', highlight: ['Acme'] }))),
    ).toBe('highlight');
    expect(colorModeOf(chart(colored(bar, { value: '#123456' })))).toBe('single');
  });
  it('normalizes authored highlights and reads a scheme or null', () => {
    expect(highlightOf(chart(line))).toEqual([]);
    expect(
      highlightOf(chart(colored(line, { field: 'company', type: 'nominal', highlight: 'Acme' }))),
    ).toEqual(['Acme']);
    expect(
      highlightOf(
        chart(colored(line, { field: 'company', type: 'nominal', highlight: ['Acme', 'Beta'] })),
      ),
    ).toEqual(['Acme', 'Beta']);
    expect(paletteOf(chart(authored))).toBe('green');
    expect(paletteOf(chart(line))).toBeNull();
  });
});

describe('color transitions', () => {
  it.each([
    ['colors.setPalette', { scheme: 'blue' }],
    ['colors.setSingleColor', { color: '#abcdef' }],
    ['colors.setHighlight', { values: ['Acme'] }],
    ['legend.setPosition', { position: 'top' }],
    ['legend.setShown', { choice: 'off' }],
  ] as const)('reads back the parsed input for %s', (name, input) => {
    const project = refineProject(name === 'colors.setSingleColor' ? 'bar' : 'line');
    const parsed = operations[name].parse(input);
    const result = run(project, name, input);
    if (!result.ok) throw new Error(result.message);
    const chart = chartOf(result.project.spec);
    if (!chart) throw new Error('Expected a chart');
    const control = { ...COLOR_CONTROLS, ...LEGEND_LABEL_CONTROLS }[name];
    expect(control.read(chart, parsed)).toEqual(parsed);
  });

  it('keeps a temporal column a column when coloring a category', () => {
    const result = run(temporalColumn(), 'colors.setSeriesColor', {
      ref: 'series:2023-01-01',
      color: '#d9622b',
    });
    if (!result.ok) throw new Error(result.message);
    expect(deriveChartType(result.project.spec)).toBe('column');
    const chart = chartOf(result.project.spec);
    expect(chart?.encoding.color).toEqual({
      field: 'date',
      type: 'nominal',
      legend: null,
      scale: {
        domain: ['2023-01-01', '2024-01-01'],
        range: ['#d9622b', '#be0600'],
      },
    });
  });

  it.each([false, true])('one color clears category paint, including highlight=%s', (highlight) => {
    const project = refineProject('bar');
    const chart = chartOf(project.spec);
    if (!chart) throw new Error('Expected a chart');
    const spec = structuredClone(chart);
    spec.mark = { type: 'bar', fill: '#123456', stroke: '#654321', opacity: 0.7 };
    spec.encoding.color = {
      field: 'company',
      type: 'nominal',
      legend: null,
      scale: { range: ['#123456'] },
      ...(highlight ? { highlight: ['Acme'] } : {}),
    };
    const start = updateSpec(project, spec);
    const expected = structuredClone(chart);
    expected.mark = { type: 'bar', opacity: 0.7, fill: '#1b7fa3' };
    delete expected.encoding.color;
    expectEdit(
      start,
      { name: 'colors.setSingleColor', input: { color: '#1b7fa3' } },
      updateSpec(start, expected),
      'Use one color, #1b7fa3',
    );
  });

  it.each([
    ['#AbC', '#aabbcc'],
    ['#aBcDeF', '#abcdef'],
    ['#abc', '#aabbcc'],
    ['#abcdef', '#abcdef'],
  ])('normalizes %s on a string mark', (input, color) => {
    const project = refineProject('bar');
    const chart = chartOf(project.spec);
    if (!chart) throw new Error('Expected a chart');
    chart.mark = 'bar';
    const start = updateSpec(project, chart);
    const expected = structuredClone(chart);
    expected.mark = { type: 'bar', fill: color };
    delete expected.encoding.color;
    expectEdit(
      start,
      { name: 'colors.setSingleColor', input: { color: input } },
      updateSpec(start, expected),
      `Use one color, ${color}`,
    );
  });

  it('names highlighted pie slices', () => {
    const project = refineProject('pie');
    const chart = chartOf(project.spec);
    if (!chart) throw new Error('Expected a chart');
    const expected = structuredClone(chart);
    expected.encoding.color = { field: 'company', type: 'nominal', highlight: ['Acme', 'Beta'] };
    expectEdit(
      project,
      { name: 'colors.setHighlight', input: { values: ['Acme', 'Beta'] } },
      updateSpec(project, expected),
      'Highlight 2 slices',
    );
  });

  it('highlights the ISO category value on a temporal column', () => {
    const project = temporalColumn();
    const chart = chartOf(project.spec);
    if (!chart) throw new Error('Expected a chart');
    const expected = structuredClone(chart);
    expected.encoding.color = {
      field: 'date',
      type: 'nominal',
      legend: null,
      highlight: ['2023-01-01'],
    };
    expectEdit(
      project,
      { name: 'colors.setHighlight', input: { values: ['2023-01-01'] } },
      updateSpec(project, expected),
      'Highlight 2023-01-01',
    );
  });
});
