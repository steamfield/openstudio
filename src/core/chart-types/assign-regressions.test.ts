/** Edge cases for assignment preservation, string keys and refusal precedence. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { autoAssign, checkAssignment, profileColumns, readAssignment } from './assign';
import { chartTypeDef } from './registry';
import { suggestChartTypes } from './suggest';
import type { GalleryTypeId } from './types';

function definition(id: GalleryTypeId) {
  const def = chartTypeDef(id);
  if (!def) throw new Error(`Missing chart definition: ${id}`);
  return def;
}

const spec: ChartSpec = {
  mark: 'line',
  encoding: {
    x: { field: 'label', type: 'nominal' },
    y: { field: 'amount', type: 'quantitative' },
  },
  data: [
    { label: 'West', series: 'A', amount: 1, other: 2 },
    { label: 'East', series: 'B', amount: 3, other: 4 },
  ],
};

describe('Assignment edge cases', () => {
  it('profiles fields first seen in later rows and excludes the chart row key', () => {
    expect(
      profileColumns({
        ...spec,
        encoding: { ...spec.encoding, key: { field: 'key', type: 'nominal' } },
        data: [
          { key: 'a', label: 'West' },
          { key: 'b', amount: '5' },
        ],
      }),
    ).toEqual({
      columns: [
        { field: 'label', type: 'text' },
        { field: 'amount', type: 'number' },
      ],
      texts: 1,
      numbers: 1,
      dates: 0,
    });
  });

  it('keeps optional roles even without repeats and leaves inputs unchanged', () => {
    const keep = { labels: ['label'], values: ['amount'], groupBy: ['series'] };
    expect(autoAssign(definition('line'), profileColumns(spec), spec.data, keep)).toEqual(keep);
    expect(keep).toEqual({ labels: ['label'], values: ['amount'], groupBy: ['series'] });
  });

  it('replaces duplicate and missing kept columns before filling required roles', () => {
    expect(
      autoAssign(definition('point'), profileColumns(spec), spec.data, {
        x: ['amount'],
        y: ['amount'],
        size: ['missing'],
      }),
    ).toEqual({ x: ['amount'], y: ['other'] });
  });

  it('compares Group by values as strings when testing unique pairs', () => {
    const rows = [
      { label: 'West', series: 1, amount: 2 },
      { label: 'West', series: '1', amount: 3 },
    ];
    const grouped = { ...spec, fields: { series: { type: 'text' as const } }, data: rows };
    expect(autoAssign(definition('line'), profileColumns(grouped), rows)).toEqual({
      labels: ['label'],
      values: ['amount'],
    });
  });

  it('distinguishes pairs even when their values contain separators', () => {
    const rows = [
      { label: 'a|b', series: 'c', amount: 1 },
      { label: 'a', series: 'b|c', amount: 2 },
      { label: 'a', series: 'd', amount: 3 },
    ];
    expect(autoAssign(definition('line'), profileColumns({ ...spec, data: rows }), rows)).toEqual({
      labels: ['label'],
      values: ['amount'],
      groupBy: ['series'],
    });
  });

  it('does not read category color as a line Group by', () => {
    expect(
      readAssignment({ ...spec, encoding: { ...spec.encoding, color: spec.encoding.x } }),
    ).toEqual({ labels: ['label'], values: ['amount'] });
  });

  it('checks all unknown columns before duplicate roles and all duplicates before types', () => {
    const def = definition('pie');
    const profile = profileColumns(spec);
    expect([
      checkAssignment(def, { labels: ['label'] }, 'values', ['label', 'missing'], profile),
      checkAssignment(def, { labels: ['label'] }, 'values', ['series', 'label'], profile),
    ]).toEqual(['missing is not in the data.', 'label is already in Labels.']);
  });

  it('ignores the question when ranking phase one suggestions', () => {
    expect(suggestChartTypes(profileColumns(spec), 'distribution')).toEqual([
      'bar',
      'column',
      'donut',
    ]);
  });
});
