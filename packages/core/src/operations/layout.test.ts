import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { newProject, updateSpec } from '../project';
import { applyOperation } from './apply';
import type { OperationContext } from './types';

/** The Layout tab's operations give today's spec, with labels that say what changed. */

const context: OperationContext = { now: () => 0, newId: () => 'id-1' };
const project = newProject(revenueSpec);

describe('layout.setMotion', () => {
  it.each<[string, ChartSpec['animation'], string]>([
    ['off', false, 'Set motion to off'],
    ['subtle', 'subtle', 'Set motion to subtle'],
    ['fluid', 'fluid', 'Set motion to fluid'],
    ['default', true, 'Set motion to standard'],
  ])('sets motion to %s', (choice, animation, label) => {
    expect(
      applyOperation(project, { name: 'layout.setMotion', input: { choice } }, context),
    ).toEqual({ ok: true, project: updateSpec(project, { ...revenueSpec, animation }), label });
  });
});

describe('layout.setWatermark', () => {
  it.each([
    [true, 'Show the OpenChart attribution'],
    [false, 'Hide the OpenChart attribution'],
  ])('sets the attribution to %s', (watermark, label) => {
    expect(
      applyOperation(project, { name: 'layout.setWatermark', input: { watermark } }, context),
    ).toEqual({ ok: true, project: updateSpec(project, { ...revenueSpec, watermark }), label });
  });

  it('names the field when the input is not a boolean', () => {
    const result = applyOperation(
      project,
      { name: 'layout.setWatermark', input: { watermark: 'yes' } },
      context,
    );
    expect(result).toMatchObject({ ok: false, reason: 'input' });
    expect(result.ok === false && result.message).toContain('watermark');
  });
});
