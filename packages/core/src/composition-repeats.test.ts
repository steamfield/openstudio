/** Repeated observation refusals for slices and categorical points. */

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { DataRow, Encoding } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../samples/patterns';
import { dataTable } from '../test/generate/tables-custom';
import { markOf } from './chart-type';
import {
  assertCompositionObservations,
  encodingRows,
  RepeatedObservationsError,
  repeatedObservations,
} from './composition';
import { parseProject } from './project';
import { chartOf, isSupported, type SupportedSpec } from './spec-kind';

const rows: DataRow[] = dataTable([
  { region: 'West', amount: 12, group: 'A' },
  { region: 'West', amount: 18, group: 'B' },
]).rows;
const category = { field: 'region', type: 'nominal' } as const;
const value = { field: 'amount', type: 'quantitative' } as const;
const series = { field: 'group', type: 'nominal' } as const;
const dot: Encoding = { x: value, y: category };

function checkSpec(spec: SupportedSpec): void {
  const chart = chartOf(spec);
  if (chart) assertCompositionObservations(markOf(chart), chart.encoding, encodingRows(spec));
}

describe('Parts of a whole', () => {
  it('refuses a repeated pie label with the existing repeats sentence', () => {
    expect(() =>
      assertCompositionObservations('arc', { theta: value, color: category }, rows),
    ).toThrow(new RepeatedObservationsError(1, ['region'], 'amount'));
  });

  it('accepts distinct slices and distinct facet panels', () => {
    expect(() =>
      assertCompositionObservations('arc', { theta: value, color: series }, rows),
    ).not.toThrow();
    expect(() =>
      assertCompositionObservations('arc', { theta: value, color: category, column: series }, rows),
    ).not.toThrow();
  });
});

describe('Bars', () => {
  it.each(['nominal', 'ordinal'] as const)(
    'refuses repeated dot categories on a %s y axis',
    (type) => {
      expect(() =>
        assertCompositionObservations('point', { ...dot, y: { ...category, type } }, rows),
      ).toThrow(new RepeatedObservationsError(1, ['region'], 'amount'));
    },
  );

  it('refuses repeated dot categories on the x axis too', () => {
    expect(() => assertCompositionObservations('point', { x: category, y: value }, rows)).toThrow(
      new RepeatedObservationsError(1, ['region'], 'amount'),
    );
  });

  it('accepts unique category and series pairs but refuses duplicate pairs', () => {
    const encoding = { ...dot, color: series };
    expect(() => assertCompositionObservations('point', encoding, rows)).not.toThrow();
    expect(() => assertCompositionObservations('point', encoding, [rows[0], rows[0]])).toThrow(
      new RepeatedObservationsError(1, ['region', 'group'], 'amount'),
    );
  });

  it('accepts distinct temporal color series but refuses repeated category and date pairs', () => {
    const datedRows = dataTable([
      { region: 'West', amount: 12, date: '2025-01-01' },
      { region: 'West', amount: 18, date: '2026-01-01' },
    ]).rows;
    const encoding: Encoding = { ...dot, color: { field: 'date', type: 'temporal' } };
    expect(() => assertCompositionObservations('point', encoding, datedRows)).not.toThrow();
    expect(() =>
      assertCompositionObservations('point', encoding, [datedRows[0], datedRows[0]]),
    ).toThrow(new RepeatedObservationsError(1, ['region', 'date'], 'amount'));
  });

  it('does not mistake a constant color or detail for a dot series', () => {
    expect(() =>
      assertCompositionObservations(
        'point',
        { ...dot, color: { value: 'black' }, detail: series },
        rows,
      ),
    ).toThrow(new RepeatedObservationsError(1, ['region'], 'amount'));
  });
});

describe('Correlation', () => {
  it('leaves quantitative scatters unchecked, including coincident points', () => {
    expect(() =>
      assertCompositionObservations('point', { x: value, y: value }, [rows[0], rows[0]]),
    ).not.toThrow();
  });

  it.each(['beeswarm', 'circle'])('leaves repeated %s categories unchecked', (mark) => {
    expect(() => assertCompositionObservations(mark, dot, rows)).not.toThrow();
  });
});

describe('existing documents', () => {
  it.each(referencePatterns.filter(({ spec }) => 'mark' in spec))(
    'keeps the $id sample valid',
    ({ spec }) => {
      if (!isSupported(spec)) throw new Error('Unsupported reference pattern.');
      expect(() => checkSpec(spec)).not.toThrow();
    },
  );

  const fixtureRoot = path.join(import.meta.dirname, 'evaluation/fixtures');
  it('finds the project fixtures it checks', () => {
    expect(
      readdirSync(fixtureRoot).filter((name) => name.endsWith('.studio.json')).length,
    ).toBeGreaterThanOrEqual(3);
  });

  it.each(readdirSync(fixtureRoot).filter((name) => name.endsWith('.studio.json')))(
    'keeps %s valid',
    (name) => {
      const project = parseProject(readFileSync(path.join(fixtureRoot, name), 'utf8'));
      expect(() => checkSpec(project.spec)).not.toThrow();
    },
  );
});

describe('repeat counts', () => {
  it('counts category and facet pairs once when two series repeat in one category', () => {
    const encoding = {
      x: value,
      y: category,
      color: series,
      column: { field: 'panel', type: 'nominal' as const },
    };
    const observations = [
      { region: 'West', panel: 'North', group: 'A', amount: 1 },
      { region: 'West', panel: 'North', group: 'A', amount: 2 },
      { region: 'West', panel: 'North', group: 'B', amount: 3 },
      { region: 'West', panel: 'North', group: 'B', amount: 4 },
      { region: 'West', panel: 'South', group: 'A', amount: 5 },
      { region: 'West', panel: 'South', group: 'A', amount: 6 },
      { region: 'East', panel: 'North', group: 'A', amount: 7 },
    ];
    let thrown: unknown;
    try {
      assertCompositionObservations('point', encoding, observations);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(RepeatedObservationsError);
    expect(thrown).toEqual(
      new RepeatedObservationsError(2, ['region', 'panel', 'group'], 'amount'),
    );
    // Keep the imported channels and metadata that this test reads.
    const spec = { mark: 'point' as const, encoding, data: observations };
    expect(repeatedObservations(spec)).toEqual(
      new RepeatedObservationsError(2, ['region', 'panel', 'group'], 'amount'),
    );
    expect(
      repeatedObservations({
        ...spec,
        data: [observations[0], observations[2], observations[4], observations[6]],
      }),
    ).toBeUndefined();
  });

  it('uses the singular sentence for one repeated category', () => {
    expect(new RepeatedObservationsError(1, ['region'], 'amount').message).toBe(
      '1 category repeats. Sum them, average them, or show a table.',
    );
  });
});
