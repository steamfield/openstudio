/** Map operations on the measure and color scale: setMeasure and setColorScale. */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { choroplethProject, STATE_ROWS } from '../../test/fixtures/map-geographies';
import { readColorScale } from '../geography/color-scale';
import { newChartFromText } from '../new-chart';
import type { StudioProject } from '../project';
import { mapOf } from '../spec-kind';
import { applied, rejectedAs, run, scaleOf, splitRange, unattached } from './map.test-support';
import type { OperationResult } from './types';

/** A refusal whose sentence the plan does not fix: it must refuse or reject the input, nothing more. */
function rejected(result: OperationResult) {
  expect(result).toMatchObject({ ok: false, reason: expect.stringMatching(/^(input|refused)$/) });
}

describe('map.setMeasure on a keyed map', () => {
  it('refuses the match column', () => {
    rejectedAs(run(choroplethProject(), 'map.setMeasure', { field: 'State' }), 'refused');
  });

  it('refuses the Region id column', () => {
    rejectedAs(run(choroplethProject(), 'map.setMeasure', { field: 'Region id' }), 'refused');
  });
});

describe('map.setMeasure to another column keeps the kind of color scale', () => {
  /** States with a second number column, Households, running 10 to 60, and a text column. */
  const rows = STATE_ROWS.map((row, position) => ({
    ...row,
    Households: (position + 1) * 10,
    Trend: position % 2 === 0 ? 'up' : 'down',
  }));

  function scaled(input: Record<string, unknown>, scheme = 'blue') {
    return applied(choroplethProject({ rows, scale: { scheme } }), 'map.setColorScale', input)
      .project;
  }

  function measured(project: StudioProject, field: string) {
    const result = applied(project, 'map.setMeasure', { field });
    expect(result.label).toBe(`Set the map measure to ${field}`);
    return result.project;
  }

  /** The project's spec with `color` as its color channel, everything else as it was. */
  function withColor(project: StudioProject, color: Record<string, unknown>) {
    const map = mapOf(project.spec) as GeoMapSpec;
    return { ...map, encoding: { ...map.encoding, color } };
  }

  // Washington DC and Puerto Rico match no state, so their Households (50 and 60) and Rates (5.5
  // and 6.1) take no part: the scales below run over Households 10 to 40 and Rate 2.9 to 5.4.
  it('keeps a continuous scale and its palette', () => {
    const before = scaled({ mode: 'continuous' });
    expect(measured(before, 'Households').spec).toEqual(
      withColor(before, {
        field: 'Households',
        type: 'quantitative',
        scale: { scheme: 'blue', type: 'linear', domain: [10, 40] },
      }),
    );
  });

  it('cuts equal ranges again from the new column, with the same number of steps', () => {
    const before = scaled({ mode: 'stepped', method: 'equal', classes: 4 });
    const { range } = splitRange(scaleOf(before));
    expect(measured(before, 'Households').spec).toEqual(
      withColor(before, {
        field: 'Households',
        type: 'quantitative',
        scale: { scheme: 'blue', type: 'threshold', domain: [17.5, 25, 32.5], range },
      }),
    );
  });

  it('keeps equal counts and their number, and clears the midpoint', () => {
    const before = scaled(
      { mode: 'stepped', method: 'quantile', classes: 3, midpoint: 4 },
      'redBlue',
    );
    const { range } = splitRange(scaleOf(before));
    expect(measured(before, 'Households').spec).toEqual(
      withColor(before, {
        field: 'Households',
        type: 'quantitative',
        scale: { scheme: 'redBlue', type: 'threshold', domain: [20, 30], range },
      }),
    );
  });

  it('restores reopened custom breaks unless another method was chosen', () => {
    const start = scaled({ mode: 'stepped', method: 'custom', breaks: [3, 4, 5] });
    const off = applied(start, 'map.setColorScale', { mode: 'continuous' });
    expect(off.label).toBe('Color the map on a continuous scale');
    const opened = unattached(off.project);
    const back = applied(opened, 'map.setColorScale', { mode: 'stepped' });
    expect(back.label).toBe('Color the map in 4 custom steps');
    expect(unattached(back.project)).toEqual(unattached(start));
    const equal = applied(opened, 'map.setColorScale', {
      mode: 'stepped',
      method: 'equal',
      classes: 3,
    });
    expect(equal.label).toBe('Color the map in 3 steps with equal ranges');
    expect(equal.project.refineSettings).toBeUndefined();
  });

  it('turns custom breaks into equal counts with as many steps', () => {
    const before = scaled({ mode: 'stepped', method: 'custom', breaks: [3, 4, 5] });
    expect(applied(before, 'map.setMeasure', { field: 'Households' }).notice).toBe(
      'Removes the custom breaks 3, 4 and 5.',
    );
    const { range } = splitRange(scaleOf(before));
    expect(measured(before, 'Households').spec).toEqual(
      withColor(before, {
        field: 'Households',
        type: 'quantitative',
        scale: { scheme: 'blue', type: 'threshold', domain: [17.5, 25, 32.5], range },
      }),
    );
  });

  it('colors a text column by category, and back to numbers starts continuous', () => {
    const before = scaled({ mode: 'stepped', method: 'quantile', classes: 5 });
    const text = measured(before, 'Trend');
    expect(text.spec).toEqual(withColor(before, { field: 'Trend', type: 'nominal' }));

    expect(measured(text, 'Rate').spec).toEqual(
      withColor(before, {
        field: 'Rate',
        type: 'quantitative',
        scale: { type: 'linear', domain: [2.9, 5.4] },
      }),
    );
  });

  it('leaves the scale alone when the measure does not change', () => {
    const before = scaled({ mode: 'stepped', method: 'custom', breaks: [3, 4, 5] });
    expect(run(before, 'map.setMeasure', { field: 'Rate' })).toEqual({
      ok: true,
      project: before,
      label: 'Set the map measure to Rate',
    });
  });
});

describe('map.setColorScale', () => {
  const blue = { scheme: 'blue' };

  it('colors in quantile steps and labels the change by its class count', () => {
    const before = choroplethProject({ scale: blue });

    const result = applied(before, 'map.setColorScale', {
      mode: 'stepped',
      method: 'quantile',
      classes: 5,
    });

    expect(result.label).toBe('Color the map in 5 steps with equal counts');
    const { rest, range } = splitRange(scaleOf(result.project));
    // Cut by core from the four states' rates, since two rows with no state hold rates too.
    expect(rest).toEqual({
      type: 'threshold',
      scheme: 'blue',
      domain: [3.26, 3.64, 4.06, 4.68],
    });
    expect(range).toHaveLength(5);
    expect(result.project.spec.data).toEqual(before.spec.data);
  });

  it('colors in equal ranges cut at breaks between the lowest and highest value, one color per class', () => {
    const result = applied(choroplethProject({ scale: blue }), 'map.setColorScale', {
      mode: 'stepped',
      method: 'equal',
      classes: 4,
    });

    expect(result.label).toBe('Color the map in 4 steps with equal ranges');
    const { rest, range } = splitRange(scaleOf(result.project));
    // Rate runs from 2.9 to 5.4 over the states the map colors, so each range is 0.625 wide.
    expect(rest).toEqual({ type: 'threshold', scheme: 'blue', domain: [3.525, 4.15, 4.775] });
    expect(range).toHaveLength(4);
  });

  it('refuses a midpoint on equal ranges, which are breaks OpenChart draws without one', () => {
    expect(
      run(choroplethProject({ scale: { scheme: 'redBlue' } }), 'map.setColorScale', {
        mode: 'stepped',
        method: 'equal',
        classes: 4,
        midpoint: 4,
      }),
    ).toEqual({
      ok: false,
      reason: 'input',
      message: '“midpoint” applies only to continuous scales and equal-count steps.',
    });
  });

  it('colors in steps between custom breaks, and a later equal scale drops them', () => {
    const custom = applied(choroplethProject({ scale: blue }), 'map.setColorScale', {
      mode: 'stepped',
      method: 'custom',
      breaks: [3, 4, 5],
    });
    expect(splitRange(scaleOf(custom.project)).rest).toEqual({
      type: 'threshold',
      scheme: 'blue',
      domain: [3, 4, 5],
    });

    const equal = applied(custom.project, 'map.setColorScale', {
      mode: 'stepped',
      method: 'equal',
      classes: 3,
    });
    expect(splitRange(scaleOf(equal.project)).rest).toEqual({
      type: 'threshold',
      scheme: 'blue',
      domain: [3.73333333333, 4.56666666667],
    });
    expect(readColorScale(mapOf(equal.project.spec) as GeoMapSpec)).toEqual({
      mode: 'stepped',
      method: 'equal',
      classes: 3,
    });
  });

  it('goes back to a continuous gradient without the classes of the stepped scale before it', () => {
    const stepped = applied(choroplethProject({ scale: blue }), 'map.setColorScale', {
      mode: 'stepped',
      method: 'quantile',
      classes: 5,
    });

    const result = applied(stepped.project, 'map.setColorScale', { mode: 'continuous' });

    expect(scaleOf(result.project)).toEqual({ type: 'linear', scheme: 'blue', domain: [2.9, 5.4] });
    expect(readColorScale(mapOf(result.project.spec) as GeoMapSpec)).toEqual({
      mode: 'continuous',
    });
  });

  it('centers a diverging palette on a midpoint, and clearing the midpoint removes it', () => {
    const before = choroplethProject({ scale: { scheme: 'redBlue' } });

    const centered = applied(before, 'map.setColorScale', { mode: 'continuous', midpoint: 4 });
    expect(scaleOf(centered.project)).toEqual({
      type: 'linear',
      scheme: 'redBlue',
      domain: [2.9, 5.4],
      domainMid: 4,
    });

    const cleared = applied(centered.project, 'map.setColorScale', { mode: 'continuous' });
    expect(scaleOf(cleared.project)).toEqual({
      type: 'linear',
      scheme: 'redBlue',
      domain: [2.9, 5.4],
    });
  });

  it('refuses a measure that is text with the sentence that asks for a numeric one', () => {
    const rows = STATE_ROWS.map((row, position) => ({
      ...row,
      Trend: position % 2 === 0 ? 'up' : 'down',
    }));
    const text = applied(choroplethProject({ rows }), 'map.setMeasure', { field: 'Trend' });
    expect(mapOf(text.project.spec)?.encoding.color?.type).toBe('nominal');

    expect(
      run(text.project, 'map.setColorScale', { mode: 'stepped', method: 'equal', classes: 5 }),
    ).toEqual({
      ok: false,
      reason: 'refused',
      message:
        'Trend is not a column of numbers, so it has no color scale. Choose a numeric measure first.',
    });
  });

  it('refuses class counts outside 2 to 9 and counts that are not whole numbers', () => {
    for (const classes of [1, 10, 4.5]) {
      rejected(
        run(choroplethProject(), 'map.setColorScale', {
          mode: 'stepped',
          method: 'equal',
          classes,
        }),
      );
    }
    for (const classes of [2, 9]) {
      expect(
        run(choroplethProject(), 'map.setColorScale', {
          mode: 'stepped',
          method: 'equal',
          classes,
        }),
      ).toMatchObject({ ok: true });
    }
  });

  it('refuses breaks that are not strictly ascending, or a single break', () => {
    for (const [breaks, pair] of [
      [[5, 4, 3], 'The break 4 comes after 5.'],
      [[3, 4, 4], 'The break 4 comes after 4.'],
      [[3, 5, 4], 'The break 4 comes after 5.'],
    ] as const) {
      expect(
        run(choroplethProject(), 'map.setColorScale', {
          mode: 'stepped',
          method: 'custom',
          breaks,
        }),
      ).toEqual({
        ok: false,
        reason: 'refused',
        message: `${pair} Put the breaks in ascending order.`,
      });
    }
    rejected(
      run(choroplethProject(), 'map.setColorScale', {
        mode: 'stepped',
        method: 'custom',
        breaks: [4],
      }),
    );
  });

  it('refuses a midpoint on a sequential palette and on custom breaks', () => {
    rejected(
      run(choroplethProject({ scale: blue }), 'map.setColorScale', {
        mode: 'continuous',
        midpoint: 4,
      }),
    );
    rejected(
      run(choroplethProject({ scale: { scheme: 'redBlue' } }), 'map.setColorScale', {
        mode: 'stepped',
        method: 'custom',
        breaks: [3, 4, 5],
        midpoint: 4,
      }),
    );
  });

  it('keeps its class count when the palette changes afterwards', () => {
    const stepped = applied(choroplethProject({ scale: blue }), 'map.setColorScale', {
      mode: 'stepped',
      method: 'quantile',
      classes: 5,
    });

    const recolored = applied(stepped.project, 'map.setPalette', { scheme: 'green' });

    expect(scaleOf(recolored.project)?.scheme).toBe('green');
    expect(readColorScale(mapOf(recolored.project.spec) as GeoMapSpec)).toEqual({
      mode: 'stepped',
      method: 'quantile',
      classes: 5,
    });
  });
});

it('the map measure takes its unit from the chosen column on creation and on a change', () => {
  const table = newChartFromText('State,Rate,Cost\nTexas,92%,$10\nOhio,95%,$20');
  const map = applied(table, 'chartType.choose', { type: 'choropleth', geography: 'us-states' });
  expect(map.label).toBe('Change chart type to Choropleth map');
  expect(mapOf(map.project.spec)?.encoding.color).toEqual({
    field: 'Rate',
    type: 'quantitative',
    scale: { type: 'linear' },
    format: '.1f%',
  });
  const changed = applied(map.project, 'map.setMeasure', { field: 'Cost' });
  expect(changed.label).toBe('Set the map measure to Cost');
  expect(mapOf(changed.project.spec)?.encoding.color).toEqual({
    field: 'Cost',
    type: 'quantitative',
    scale: { type: 'linear' },
    format: 'currency',
  });
});
