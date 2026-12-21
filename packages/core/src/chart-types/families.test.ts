import { type ChartSpec, isChartSpec } from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { dataTable } from '../../test/generate/tables-custom';
import { CompositionError, RepeatedObservationsError } from '../composition';
import revenue from '../evaluation/fixtures/revenue.studio.json';
import revenueBars from '../evaluation/fixtures/revenue-bars.studio.json';
import visits from '../evaluation/fixtures/visits.studio.json';
import { parseEnvelope } from '../project-format/parse';
import { isSupported, type SupportedSpec } from '../spec-kind';
import { deriveType } from './derive';
import { ASSIGNMENT_FIXTURES } from './fixtures.test-support';
import { chartTypeDef } from './registry';
import type { ColumnAssignment, GalleryGroup, GalleryTypeId } from './types';

type AssignmentFixture = {
  name: string;
  spec: SupportedSpec;
  first: GalleryTypeId | null;
  assignment: ColumnAssignment;
};

// Inference needs the original channels before the gallery assigns fields.
const input: ChartSpec = {
  mark: 'bar',
  data: dataTable([
    { region: 'West', group: 'A', amount: 12, end: 18 },
    { region: 'East', group: 'B', amount: 8, end: 14 },
  ]).rows,
  encoding: {
    x: { field: 'amount', type: 'quantitative' },
    y: { field: 'region', type: 'nominal' },
  },
};
const basic = { labels: ['region'], values: ['amount'] };
const grouped = { ...basic, groupBy: ['group'] };
const builds: [GalleryGroup, GalleryTypeId, ColumnAssignment][] = [
  ['Bars', 'bar', basic],
  ['Bars', 'stacked-bar', grouped],
  ['Bars', 'grouped-bar', grouped],
  ['Bars', 'split-bars', grouped],
  ['Bars', 'lollipop', grouped],
  ['Bars', 'dot', grouped],
  ['Bars', 'range', { ...basic, end: ['end'] }],
  ['Columns', 'column', basic],
  ['Columns', 'stacked-column', grouped],
  ['Columns', 'grouped-column', grouped],
  ['Lines and areas', 'line', grouped],
  ['Lines and areas', 'area', grouped],
  ['Lines and areas', 'stacked-area', grouped],
  ['Parts of a whole', 'pie', basic],
  ['Parts of a whole', 'donut', basic],
  ['Parts of a whole', 'election-donut', basic],
  ['Distribution', 'histogram', { values: ['amount'] }],
  ['Correlation', 'point', { x: ['amount'], y: ['end'], groupBy: ['group'] }],
  ['Tables and maps', 'table', {}],
];
const groups: GalleryGroup[] = [
  'Bars',
  'Columns',
  'Lines and areas',
  'Parts of a whole',
  'Distribution',
  'Correlation',
  'Tables and maps',
];

for (const group of groups) {
  describe(group, () => {
    it.each(builds.filter(([name]) => name === group))(
      '%s build %s derives to its own id',
      (_group, id, assignment) => {
        const built = chartTypeDef(id)?.build(input, assignment);
        if (!built) throw new Error(`Missing build for ${id}`);
        expect(deriveType(built)).toBe(id);
      },
    );
  });
}

describe('Existing fixtures', () => {
  it.each([
    ['revenue', revenue.spec, 'line'],
    ['revenue-bars', revenueBars.spec, 'grouped-column'],
    ['visits', visits.spec, 'line'],
  ])('%s derives to %s', (_name, input, expected) => {
    const { spec } = parseEnvelope(input);
    if (!isChartSpec(spec)) throw new Error('Expected a chart fixture');
    expect(deriveType(spec)).toBe(expected);
  });

  it('derives every reference pattern to its written expected id', () => {
    expect(
      referencePatterns.map(({ id, spec }) => {
        if (!isSupported(spec)) throw new Error(`Unsupported pattern ${id}`);
        return [id, deriveType(spec)];
      }),
    ).toEqual([
      ['line', 'line'],
      ['ranking', 'bar'],
      ['composition', 'stacked-area'],
      ['distribution', 'dot'],
      ['change', 'range'],
      ['map', 'map'],
      ['table', 'table'],
      ['narrative', 'line'],
      ['relationship', 'point'],
      ['small-multiples', 'split-bars'],
      ['record', 'column'],
    ]);
  });
});

describe('Assignment fixtures', () => {
  // A fixture with no first suggestion has nothing to build; assign.test.ts checks its empty ranking.
  const fixtures: readonly AssignmentFixture[] = ASSIGNMENT_FIXTURES.filter(
    (fixture) => fixture.first !== null,
  );
  it.each(fixtures)(
    '$name: the first suggestion builds and validates',
    ({ name, spec, first, assignment }) => {
      if (first === null) throw new Error(`${name} has no first suggestion`);
      const build = () => {
        const def = chartTypeDef(first);
        if (!def) throw new Error(`Missing definition for ${first}`);
        return def.build(spec, assignment);
      };
      if (name.includes('repeat')) {
        expect(build).toThrow(CompositionError);
        expect(build).toThrow(new RepeatedObservationsError(1, ['region'], 'sales'));
      } else {
        expect(validateSpec(build()).errors).toEqual([]);
      }
    },
  );
});
