import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap, validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { choroplethProject } from '../../test/fixtures/map-geographies';
import { mapOf } from '../spec-kind';
import { type ColorScaleModel, readColorScale, writeColorScale } from './color-scale';

/** The attached choropleth the model is written onto, colored by `Rate` in the named palette. */
function rateMap(scheme: string): GeoMapSpec {
  const map = mapOf(choroplethProject({ scale: { scheme } }).spec);
  if (!map) throw new Error('Expected a map.');
  return map;
}

function scaleOf(map: GeoMapSpec) {
  return map.encoding.color?.scale;
}

/** A scale split into its color range and everything else, so the rest can be compared whole. */
function splitRange(map: GeoMapSpec) {
  const { range, ...rest } = scaleOf(map) ?? {};
  return { rest, range };
}

const MODELS: { name: string; scheme: string; model: ColorScaleModel }[] = [
  { name: 'continuous', scheme: 'blue', model: { mode: 'continuous' } },
  {
    name: 'continuous with a midpoint',
    scheme: 'redBlue',
    model: { mode: 'continuous', midpoint: 4 },
  },
  { name: 'equal steps', scheme: 'blue', model: { mode: 'stepped', method: 'equal', classes: 5 } },
  {
    name: 'quantile steps',
    scheme: 'green',
    model: { mode: 'stepped', method: 'quantile', classes: 7 },
  },
  {
    name: 'equal steps with a midpoint',
    scheme: 'brownTeal',
    model: { mode: 'stepped', method: 'equal', classes: 6, midpoint: 4 },
  },
  {
    name: 'custom breaks',
    scheme: 'orange',
    model: { mode: 'stepped', method: 'custom', breaks: [3, 4, 5.5] },
  },
];

describe('writeColorScale then readColorScale', () => {
  it.each(MODELS)('round-trips $name', ({ scheme, model }) => {
    expect(readColorScale(writeColorScale(rateMap(scheme), model))).toEqual(model);
  });
});

describe('writeColorScale', () => {
  it('writes a continuous scale as a linear scale in the same palette, with no classes', () => {
    const map = writeColorScale(rateMap('blue'), { mode: 'continuous' });

    expect(scaleOf(map)).toEqual({ type: 'linear', scheme: 'blue' });
  });

  it('writes equal steps as a quantize scale with one color per class', () => {
    const { rest, range } = splitRange(
      writeColorScale(rateMap('blue'), { mode: 'stepped', method: 'equal', classes: 5 }),
    );

    expect(rest).toEqual({ type: 'quantize', scheme: 'blue' });
    expect(range).toHaveLength(5);
    expect(range?.every((color) => typeof color === 'string')).toBe(true);
  });

  it('writes quantile steps as a quantile scale with one color per class', () => {
    const { rest, range } = splitRange(
      writeColorScale(rateMap('green'), { mode: 'stepped', method: 'quantile', classes: 7 }),
    );

    expect(rest).toEqual({ type: 'quantile', scheme: 'green' });
    expect(range).toHaveLength(7);
  });

  it('writes custom breaks as a threshold scale whose domain is the breaks', () => {
    const { rest } = splitRange(
      writeColorScale(rateMap('blue'), { mode: 'stepped', method: 'custom', breaks: [3, 4, 5.5] }),
    );

    expect(rest).toEqual({ type: 'threshold', scheme: 'blue', domain: [3, 4, 5.5] });
  });

  it('writes a midpoint as domainMid', () => {
    expect(
      scaleOf(writeColorScale(rateMap('redBlue'), { mode: 'continuous', midpoint: 4 })),
    ).toEqual({ type: 'linear', scheme: 'redBlue', domainMid: 4 });
    expect(
      splitRange(
        writeColorScale(rateMap('redBlue'), {
          mode: 'stepped',
          method: 'quantile',
          classes: 6,
          midpoint: 0,
        }),
      ).rest,
    ).toEqual({ type: 'quantile', scheme: 'redBlue', domainMid: 0 });
  });

  it('draws its class colors from the palette it keeps', () => {
    const model: ColorScaleModel = { mode: 'stepped', method: 'equal', classes: 5 };

    const blue = splitRange(writeColorScale(rateMap('blue'), model)).range;
    const orange = splitRange(writeColorScale(rateMap('orange'), model)).range;

    expect(blue).toHaveLength(5);
    expect(orange).toHaveLength(5);
    expect(blue).not.toEqual(orange);
  });

  it('leaves nothing of the scale before it: classes, breaks and midpoint', () => {
    const custom = writeColorScale(rateMap('redBlue'), {
      mode: 'stepped',
      method: 'custom',
      breaks: [3, 4, 5],
    });
    const stepped = writeColorScale(custom, {
      mode: 'stepped',
      method: 'quantile',
      classes: 5,
      midpoint: 4,
    });
    expect(splitRange(stepped).rest).toEqual({
      type: 'quantile',
      scheme: 'redBlue',
      domainMid: 4,
    });

    expect(scaleOf(writeColorScale(stepped, { mode: 'continuous' }))).toEqual({
      type: 'linear',
      scheme: 'redBlue',
    });
    expect(
      splitRange(writeColorScale(stepped, { mode: 'stepped', method: 'equal', classes: 3 })).rest,
    ).toEqual({ type: 'quantize', scheme: 'redBlue' });
  });

  it('changes only the color scale and never the map it is given', () => {
    const map = rateMap('blue');
    const before = structuredClone(map);

    const written = writeColorScale(map, { mode: 'stepped', method: 'equal', classes: 4 });

    expect(map).toEqual(before);
    expect({ ...written, encoding: { ...written.encoding, color: undefined } }).toEqual({
      ...before,
      encoding: { ...before.encoding, color: undefined },
    });
    expect({ ...written.encoding.color, scale: undefined }).toEqual({
      ...before.encoding.color,
      scale: undefined,
    });
  });
});

describe('readColorScale', () => {
  it('has no model for a text measure', () => {
    const map = rateMap('blue');

    expect(
      readColorScale({
        ...map,
        encoding: { ...map.encoding, color: { field: 'State', type: 'nominal' } },
      }),
    ).toBeUndefined();
  });

  /** `rateMap` with its color scale replaced by `scale`, or with none. */
  function withScale(scale: Record<string, unknown> | undefined): GeoMapSpec {
    const map = rateMap('blue');
    const color = map.encoding.color;
    if (!color) throw new Error('Expected a color channel.');
    const { scale: _scale, ...rest } = color;
    return {
      ...map,
      encoding: { ...map.encoding, color: scale ? { ...rest, scale } : rest },
    } as GeoMapSpec;
  }

  it('reads a scale with no type as five equal steps, as OpenChart classes it', () => {
    expect(readColorScale(withScale(undefined))).toEqual({
      mode: 'stepped',
      method: 'equal',
      classes: 5,
    });
    expect(readColorScale(withScale({ scheme: 'redBlue', domainMid: 4 }))).toEqual({
      mode: 'stepped',
      method: 'equal',
      classes: 5,
      midpoint: 4,
    });
    expect(readColorScale(withScale({ range: ['#ffffff', '#888888', '#000000'] }))).toEqual({
      mode: 'stepped',
      method: 'equal',
      classes: 3,
    });
    const legend = compileGeoMap(withScale(undefined), {
      width: 640,
      height: 360,
    }).continuousLegend;
    expect([legend?.mode, legend?.bins.length]).toEqual(['binned', 5]);
  });

  it('reads log, sqrt and pow as continuous, and a type a map ignores as equal steps', () => {
    for (const type of ['log', 'sqrt', 'pow'])
      expect(readColorScale(withScale({ type }))).toEqual({ mode: 'continuous' });
    expect(readColorScale(withScale({ type: 'ordinal' }))).toEqual({
      mode: 'stepped',
      method: 'equal',
      classes: 5,
    });
  });
});

describe('a written color scale', () => {
  const widths = { width: 640, height: 360 };

  it.each(MODELS)('validates and compiles for $name', ({ scheme, model }) => {
    const map = writeColorScale(rateMap(scheme), model);

    expect(validateSpec(map).errors).toEqual([]);
    expect(compileGeoMap(map, widths).warnings.map(({ code }) => code)).not.toContain(
      'SCALE_TYPE_IGNORED',
    );
  });

  it('draws a gradient legend for a continuous scale', () => {
    const layout = compileGeoMap(writeColorScale(rateMap('blue'), { mode: 'continuous' }), widths);

    expect(layout.continuousLegend?.mode).toBe('gradient');
  });

  it('draws swatches for equal, quantile and custom steps, one for each class of the last two', () => {
    const binned = (model: ColorScaleModel) =>
      compileGeoMap(writeColorScale(rateMap('blue'), model), widths).continuousLegend;

    // Equal steps round their breaks, so the engine decides how many swatches that makes.
    const equal = binned({ mode: 'stepped', method: 'equal', classes: 4 });
    expect(equal?.mode).toBe('binned');
    expect(equal?.bins.length).toBeGreaterThan(1);
    const quantile = binned({ mode: 'stepped', method: 'quantile', classes: 3 });
    expect([quantile?.mode, quantile?.bins.length]).toEqual(['binned', 3]);
    const custom = binned({ mode: 'stepped', method: 'custom', breaks: [3, 4, 5.5] });
    expect([custom?.mode, custom?.bins.length]).toEqual(['binned', 4]);
  });
});
