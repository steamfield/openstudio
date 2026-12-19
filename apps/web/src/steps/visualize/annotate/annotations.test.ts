import { annotationFrom } from '@openstudio/core/operations/annotate';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartOf } from '@openstudio/core/spec-kind';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { describe, expect, it } from 'vitest';
import {
  ANNOTATION_KIND_OPTIONS,
  type AnnotationDraft,
  annotationLabel,
  placementAxis,
  placementWords,
} from './annotations';

const blank: AnnotationDraft = { kind: 'refline', axis: 'y', x: '', y: '', text: 'Target' };

describe('annotations', () => {
  it.each(['line', 'bar', 'donut'] as const)(
    'chooses a placement axis and hint word for %s',
    (type) => {
      const chart = chartOf(chartProject(type, { refine: 0 }).spec);
      if (!chart) throw new Error('Expected chart');
      expect(placementAxis(chart)).toBe(type === 'donut' ? null : 'x');
      expect(placementAxis(chart)).toBe(type === 'donut' ? null : 'x');
      expect(placementWords(chart)).toBe(type === 'line' ? 'years' : 'chart');
    },
  );
  it('offers Text, Range and Line', () => {
    expect(ANNOTATION_KIND_OPTIONS.map((option) => [option.value, option.label])).toEqual([
      ['text', 'Text'],
      ['range', 'Range'],
      ['refline', 'Line'],
    ]);
  });

  it('needs an anchor value', () => {
    expect(() => annotationFrom(revenueSpec, { ...blank, y: '  ' }, 'a1')).toThrow(
      'Enter an anchor value.',
    );
  });

  it('needs a numeric anchor on a numeric axis', () => {
    expect(() => annotationFrom(revenueSpec, { ...blank, y: 'lots' }, 'a1')).toThrow(
      'Use a numeric anchor on a numeric axis.',
    );
  });

  it('draws a dashed reference line at a numeric value', () => {
    expect(annotationFrom(revenueSpec, { ...blank, y: '400' }, 'a1')).toEqual({
      id: 'a1',
      type: 'refline',
      y: 400,
      label: 'Target',
      style: 'dashed',
    });
  });

  it('keeps an x anchor on a temporal axis as typed', () => {
    const draft: AnnotationDraft = { ...blank, axis: 'x', x: '2021-01-01', text: 'Launch' };
    expect(annotationFrom(revenueSpec, draft, 'a2')).toEqual({
      id: 'a2',
      type: 'refline',
      x: '2021-01-01',
      label: 'Launch',
      style: 'dashed',
    });
  });

  it('places a text callout at both anchors', () => {
    const draft: AnnotationDraft = { kind: 'text', axis: 'y', x: '2022', y: '350', text: 'Peak' };
    expect(annotationFrom(revenueSpec, draft, 'a3')).toEqual({
      id: 'a3',
      type: 'text',
      x: '2022',
      y: 350,
      text: 'Peak',
    });
  });

  it('names an annotation by its text, then its label, then its anchor', () => {
    expect(annotationLabel({ type: 'text', x: 1, y: 2, text: 'Peak' })).toBe('Peak');
    expect(annotationLabel({ type: 'refline', y: 4, label: 'Target' })).toBe('Target');
    expect(annotationLabel({ type: 'refline', y: 4 })).toBe('4');
    expect(
      annotationLabel({ type: 'range', x1: '2020-01-01T00:00:00.000Z', x2: '2021', label: '' }),
    ).toBe('2020-01-01');
  });
});
