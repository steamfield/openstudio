import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { newProject, updateSpec } from '../project';
import { applyOperation } from './apply';
import { operations } from './registry';
import { type OperationContext, OperationInputError, OperationRefusedError } from './types';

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

describe('layout.setLogo', () => {
  const theme = {
    logo: {
      src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      height: 16,
    },
  };

  it('hides and shows the logo while keeping the rest of chrome', () => {
    const current = updateSpec(project, { ...project.spec, theme });
    const before = structuredClone(current);
    const hidden = applyOperation(
      current,
      { name: 'layout.setLogo', input: { show: false } },
      context,
    );
    expect(hidden).toEqual({
      ok: true,
      project: updateSpec(current, {
        ...current.spec,
        chrome: { ...current.spec.chrome, logo: false },
      }),
      label: 'Hide the logo',
    });
    if (!hidden.ok) throw new Error(hidden.message);
    expect(
      applyOperation(hidden.project, { name: 'layout.setLogo', input: { show: true } }, context),
    ).toEqual({ ok: true, project: current, label: 'Show the logo' });
    expect(current).toEqual(before);
  });

  it('showing the logo removes chrome when the logo was its only key', () => {
    const { chrome: _chrome, ...rest } = project.spec;
    const current = updateSpec(project, { ...rest, theme, chrome: { logo: false } });
    expect(
      applyOperation(current, { name: 'layout.setLogo', input: { show: true } }, context),
    ).toEqual({
      ok: true,
      project: updateSpec(current, { ...rest, theme }),
      label: 'Show the logo',
    });
  });

  it.each([true, false])('refuses show %s when the theme has no logo', (show) => {
    const message = 'This theme has no logo. Add one in Edit themes.';
    expect(() => operations['layout.setLogo'].run(project, show, context)).toThrowError(
      new OperationRefusedError(message),
    );
    expect(applyOperation(project, { name: 'layout.setLogo', input: { show } }, context)).toEqual({
      ok: false,
      reason: 'refused',
      message,
    });
  });

  it.each(['yes', null, undefined, 42])('names show when %j is not a boolean', (show) => {
    const message = '“show” must be true or false.';
    expect(() => operations['layout.setLogo'].parse({ show })).toThrowError(
      new OperationInputError(message),
    );
    expect(applyOperation(project, { name: 'layout.setLogo', input: { show } }, context)).toEqual({
      ok: false,
      reason: 'input',
      message,
    });
  });
});
