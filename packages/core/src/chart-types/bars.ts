/** Builds horizontal bar, point and interval chart types. */

import type { Encoding, EncodingChannel } from '@opendata-ai/openchart-core';
import { assertCompositionObservations, CompositionError, encodingRows } from '../composition';
import { fieldType } from '../document';
import { chartOf, type SupportedSpec } from '../spec-kind';
import {
  chartBase,
  groupChannel,
  keyEncoding,
  requireRole,
  roleChannel,
  roleField,
} from './build-base';
import { chartTypeMetadata } from './metadata';
import type { ChartTypeBehavior, ColumnAssignment, ColumnProfile } from './types';

type BarId = 'bar' | 'stacked-bar' | 'grouped-bar' | 'split-bars' | 'lollipop' | 'dot' | 'range';

function fitReason(profile: ColumnProfile, id: BarId): string | undefined {
  if (profile.numbers < 1) return 'Needs one numeric column';
  if (id === 'range' && (profile.numbers < 2 || profile.texts < 1))
    return 'Needs two numeric columns and a category column';
  if (id === 'bar' && profile.texts + profile.dates < 1) return 'Needs a category or date column';
  if ((id === 'lollipop' || id === 'dot') && profile.texts < 1) return 'Needs a category column';
  if (
    ['stacked-bar', 'grouped-bar', 'split-bars'].includes(id) &&
    (profile.texts < 1 || profile.texts + profile.dates < 2) &&
    (profile.numbers < 2 || profile.texts + profile.dates < 1)
  )
    return 'Needs several series';
  return undefined;
}

function buildBars(spec: SupportedSpec, assignment: ColumnAssignment, id: BarId): SupportedSpec {
  const def = chartTypeMetadata(id)!;
  const labels = requireRole(def, spec, assignment, 'labels');
  const values = requireRole(def, spec, assignment, 'values');
  const { stack: _stack, ...valueChannel } = roleChannel(spec, values);
  const encoding: Encoding & { x: EncodingChannel; y: EncodingChannel } = {
    ...keyEncoding(spec),
    x: { ...valueChannel, type: 'quantitative' },
    y: roleChannel(spec, labels),
  };
  if (id === 'dot') encoding.y = { ...encoding.y!, type: 'nominal' };
  if (id === 'stacked-bar') encoding.x = { ...encoding.x!, stack: 'zero' };
  if (id === 'grouped-bar') encoding.x = { ...encoding.x!, stack: null };
  if (id === 'stacked-bar' || id === 'grouped-bar' || id === 'split-bars') {
    const group = requireRole(def, spec, assignment, 'groupBy');
    if (id === 'split-bars') {
      const { sort, ...channel } = roleChannel(spec, group);
      encoding.column = {
        ...channel,
        type: 'nominal',
        ...(sort === 'ascending' || sort === 'descending' || sort === null ? { sort } : {}),
      };
    } else encoding.color = groupChannel(spec, group);
  } else if ((id === 'lollipop' || id === 'dot') && roleField(assignment, 'groupBy')) {
    encoding.color = groupChannel(spec, requireRole(def, spec, assignment, 'groupBy'));
  }
  if (id === 'range') {
    const end = requireRole(def, spec, assignment, 'end');
    const endpoint = roleChannel(spec, end);
    if (fieldType(encodingRows(spec), end, spec.fields) !== 'number')
      throw new CompositionError('Choose a numeric interval endpoint.');
    encoding.x2 = { ...endpoint, type: 'quantitative' };
  }
  const mark =
    id === 'lollipop' ? 'lollipop' : id === 'dot' ? 'point' : id === 'range' ? 'range' : 'bar';
  assertCompositionObservations(mark, encoding, encodingRows(spec));
  if (mark === 'lollipop') return { ...chartBase(spec), mark: 'lollipop', encoding };
  if (mark === 'point') return { ...chartBase(spec), mark: 'point', encoding };
  if (mark === 'range') return { ...chartBase(spec), mark: 'range', encoding };
  if (id === 'split-bars') {
    const resolve = chartOf(spec)?.resolve;
    return {
      ...chartBase(spec),
      mark: 'bar',
      encoding,
      resolve: { ...resolve, scale: { x: 'shared', ...resolve?.scale } },
    };
  }
  return { ...chartBase(spec), mark: 'bar', encoding };
}

/** Behaviors for the seven horizontal chart types.
 * @throws {CompositionError} When an assignment cannot represent the observations.
 * @throws {Error} When OpenChart cannot run authored transforms.
 */
export const barBehaviors: Record<BarId, ChartTypeBehavior> = {
  bar: {
    fits: (profile) => fitReason(profile, 'bar'),
    build: (spec, assignment) => buildBars(spec, assignment, 'bar'),
  },
  'stacked-bar': {
    fits: (profile) => fitReason(profile, 'stacked-bar'),
    build: (spec, assignment) => buildBars(spec, assignment, 'stacked-bar'),
  },
  'grouped-bar': {
    fits: (profile) => fitReason(profile, 'grouped-bar'),
    build: (spec, assignment) => buildBars(spec, assignment, 'grouped-bar'),
  },
  'split-bars': {
    fits: (profile) => fitReason(profile, 'split-bars'),
    build: (spec, assignment) => buildBars(spec, assignment, 'split-bars'),
  },
  lollipop: {
    fits: (profile) => fitReason(profile, 'lollipop'),
    build: (spec, assignment) => buildBars(spec, assignment, 'lollipop'),
  },
  dot: {
    fits: (profile) => fitReason(profile, 'dot'),
    build: (spec, assignment) => buildBars(spec, assignment, 'dot'),
  },
  range: {
    fits: (profile) => fitReason(profile, 'range'),
    build: (spec, assignment) => buildBars(spec, assignment, 'range'),
  },
};
