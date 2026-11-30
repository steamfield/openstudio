/** Color settings preserve the rest of an authored project. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';
import { deriveChartType } from '../chart-type';
import { type StudioProject, updateSpec } from '../project';
import { colorModeOf, highlightOf, paletteOf } from '../refine/color-controls';
import { chartOf } from '../spec-kind';

function chart(project: StudioProject): ChartSpec {
  const spec = chartOf(project.spec);
  if (!spec) throw new Error('Expected a chart');
  return structuredClone(spec);
}
function colored(project: StudioProject, color: ChartSpec['encoding']['color']): StudioProject {
  const spec = chart(project);
  spec.encoding.color = color;
  return updateSpec(project, spec);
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
    ));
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
  it.each([
    'bar',
    'column',
  ] as const)('colors a %s category using the compiled palette for others', (type) => {
    const start = refineProject(type);
    expectEdit(
      start,
      { name: 'colors.setSeriesColor', input: { ref: 'series:Acme', color: '#d9622b' } },
      colored(start, {
        field: 'company',
        type: 'nominal',
        legend: null,
        scale: { domain: ['Acme', 'Beta', 'Core'], range: ['#d9622b', '#b58245', '#587fc8'] },
      }),
      `Set the Acme ${type} color to #d9622b`,
    );
  });
  it('keeps series wording on a line', () => {
    expectEdit(
      line,
      { name: 'colors.setSeriesColor', input: { ref: 'series:Acme', color: '#c0392b' } },
      colored(line, {
        field: 'company',
        type: 'nominal',
        scale: { domain: ['Acme', 'Beta'], range: ['#c0392b', '#8a5b16'] },
      }),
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
    refusal(refineProject(type), name, input, message));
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
