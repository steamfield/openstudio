import type { ChartSpec, GeoMapSpec } from '@opendata-ai/openchart-core';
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

describe('layout.setHeight', () => {
  const run = (current: typeof project, height: unknown) =>
    applyOperation(current, { name: 'layout.setHeight', input: { height } }, context);

  it('saves a height and keeps the chrome layout', () => {
    const grown = updateSpec(project, { ...revenueSpec, chromeLayout: 'grow' });
    expect(run(grown, 640)).toEqual({
      ok: true,
      project: updateSpec(grown, { ...revenueSpec, chromeLayout: 'grow', height: 640 }),
      label: 'Set chart height',
    });
  });

  it('resets to Auto by removing the height and nothing else', () => {
    const sized = updateSpec(project, { ...revenueSpec, chromeLayout: 'grow', height: 640 });
    expect(run(sized, null)).toEqual({
      ok: true,
      project: updateSpec(project, { ...revenueSpec, chromeLayout: 'grow' }),
      label: 'Reset chart height',
    });
  });

  it.each([199, 2401, 450.5])('refuses %s pixels', (height) => {
    expect(run(project, height)).toEqual({
      ok: false,
      reason: 'input',
      message: 'Use a whole number of pixels from 200 to 2400 for the height.',
    });
  });

  it('asks small multiples for at least 320 pixels', () => {
    const faceted = updateSpec(project, {
      ...revenueSpec,
      mark: 'line',
      encoding: {
        x: { field: 'year', type: 'temporal' },
        y: { field: 'revenue', type: 'quantitative' },
        facet: { field: 'id', type: 'nominal' },
      },
    });
    expect(run(faceted, 300)).toEqual({
      ok: false,
      reason: 'input',
      message: 'Use a whole number of pixels from 320 to 2400 for the height.',
    });
    expect(run(faceted, 320)).toMatchObject({ ok: true, label: 'Set chart height' });
  });

  it('saves a height on a map', () => {
    const spec: GeoMapSpec = {
      type: 'map',
      data: [{ id: 'A', rate: 2 }],
      geo: { features: { type: 'FeatureCollection', features: [] } },
      encoding: {
        key: { field: 'id', type: 'nominal' },
        color: { field: 'rate', type: 'quantitative' },
      },
    };
    const map = newProject(spec);
    const result = run(map, 900);
    expect(result).toMatchObject({ ok: true, label: 'Set chart height' });
    expect(result.ok && result.project.spec).toMatchObject({ type: 'map', height: 900 });
  });

  it('refuses a table', () => {
    const table = newProject({ type: 'table', data: [{ a: 1 }], columns: [{ key: 'a' }] });
    expect(run(table, 600)).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Tables grow with their rows, so they have no height.',
    });
  });

  it('names the field when the height is not a number', () => {
    expect(run(project, '600')).toEqual({
      ok: false,
      reason: 'input',
      message: '“height” must be a finite number.',
    });
  });
});
