import type { ReaderObservation } from '@opendata-ai/openchart-core';
import { compareObservations } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { comparisonOf, datumRows, observationsOf } from '../editor/canvas/observations';
import { referencePatterns, revenueSpec } from '../samples/patterns';

function observation(
  observationId: string,
  datum: ReaderObservation['datum'],
  extra: Partial<ReaderObservation> = {},
): ReaderObservation {
  return { observation: observationId, datum, persistent: true, state: 'visible', ...extra };
}

const amazon = observation('amazon_2023', { id: 'amazon_2023', company: 'Amazon', revenue: 575 });
const apple = observation('apple_2023', { id: 'apple_2023', company: 'Apple', revenue: 383 });

describe('observation details', () => {
  it('shows pinned observations over the preview', () => {
    expect(observationsOf({ preview: amazon, pinned: [apple], announcement: '' })).toEqual([apple]);
    expect(observationsOf({ preview: amazon, pinned: [], announcement: '' })).toEqual([amazon]);
    expect(observationsOf({ preview: null, pinned: [], announcement: '' })).toEqual([]);
  });

  it('drops identity fields and adds the unit to the term', () => {
    expect(datumRows(amazon, revenueSpec)).toEqual([
      { term: 'company', detail: 'Amazon' },
      { term: 'revenue (USD billions)', detail: '575' },
    ]);
  });

  it('uses the field label and shows missing values and lists', () => {
    const map = referencePatterns.find((item) => item.id === 'map');
    if (!map) throw new Error('No map sample');
    const country = observation('FRA', { id: 'FRA', gdp: null, tags: ['EU', 'G7'] });
    expect(datumRows(country, map.spec as typeof revenueSpec)).toEqual([
      { term: 'Country code', detail: 'FRA' },
      { term: 'GDP per capita (USD)', detail: 'Missing' },
      { term: 'tags', detail: 'EU, G7' },
    ]);
  });

  it('describes a changed value', () => {
    const changed = observation('amazon_2023', amazon.datum, {
      previous: { ...amazon.datum, revenue: 514 },
    });
    expect(datumRows(changed, revenueSpec)[1]).toEqual({
      term: 'revenue (USD billions)',
      detail: 'was 514, now 575',
    });
  });

  it('leads aggregates and filtered observations with their status', () => {
    const group = observation(
      'group',
      { company: 'Amazon' },
      { kind: 'aggregate', state: 'filtered' },
    );
    expect(datumRows(group, revenueSpec)).toEqual([
      { term: 'Observation', detail: 'Aggregated group' },
      { term: 'Status', detail: 'Filtered out' },
      { term: 'company', detail: 'Amazon' },
    ]);
  });

  it('compares two observations on the same numeric measure', () => {
    const metadata = revenueSpec.fields?.revenue;
    if (!metadata) throw new Error('No revenue metadata');
    expect(comparisonOf([amazon, apple], revenueSpec)).toEqual(
      compareObservations(575, 383, metadata, metadata),
    );
  });

  it('compares nothing without two numbers or measure metadata', () => {
    const missing = observation('meta_2023', { id: 'meta_2023', company: 'Meta', revenue: null });
    expect(comparisonOf([amazon, missing], revenueSpec)).toBeNull();
    expect(comparisonOf([amazon], revenueSpec)).toBeNull();
    expect(comparisonOf([amazon, apple], { ...revenueSpec, fields: {} })).toBeNull();
  });
});
