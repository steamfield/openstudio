import type { Annotation } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { annotationFrom } from '../../../core/operations/annotate';
import { revenueSpec } from '../../../samples/patterns';
import {
  ANNOTATION_KIND_OPTIONS,
  type AnnotationDraft,
  annotationLabel,
  REFERENCE_AXIS_OPTIONS,
} from './annotations';

const blank: AnnotationDraft = { kind: 'refline', axis: 'y', x: '', y: '', text: 'Target' };

describe('annotations', () => {
  it('offers reference lines and text callouts on either axis', () => {
    expect(ANNOTATION_KIND_OPTIONS.map((option) => [option.value, option.label])).toEqual([
      ['refline', 'Reference line'],
      ['text', 'Text callout'],
    ]);
    expect(REFERENCE_AXIS_OPTIONS.map((option) => [option.value, option.label])).toEqual([
      ['y', 'Y · horizontal line'],
      ['x', 'X · vertical line'],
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
      responsive: false,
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
      responsive: false,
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
      responsive: false,
    });
  });

  it('names an annotation by its text, then its label, then its type', () => {
    expect(annotationLabel({ type: 'text', x: 1, y: 2, text: 'Peak' })).toBe('Peak');
    expect(annotationLabel({ type: 'refline', y: 4, label: 'Target' })).toBe('Target');
    expect(annotationLabel({ type: 'refline', y: 4 } as Annotation)).toBe('refline');
  });
});
