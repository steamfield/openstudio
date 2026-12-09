import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap, validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { choroplethProject } from '../../test/fixtures/map-geographies';
import { mapOf } from '../spec-kind';
import {
  type ColorScaleModel,
  readColorScale,
  recolorColorScale,
  writeColorScale,
} from './color-scale';

/**
 * The attached choropleth the model is written onto, colored by `Rate` in the named palette. Its
 * four states run 2.9 to 5.4; Washington DC (5.5) and Puerto Rico (6.1) match no state and take no
 * part in the scale, so core writes its ends and breaks from the four.
 */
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
    name: 'quantile steps with a midpoint',
    scheme: 'brownTeal',
    model: { mode: 'stepped', method: 'quantile', classes: 6, midpoint: 4 },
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

    expect(scaleOf(map)).toEqual({ type: 'linear', scheme: 'blue', domain: [2.9, 5.4] });
  });

  it('writes equal steps as threshold breaks cutting the values 2.9 to 5.4 into equal ranges', () => {
    const { rest, range } = splitRange(
      writeColorScale(rateMap('blue'), { mode: 'stepped', method: 'equal', classes: 5 }),
    );

    expect(rest).toEqual({ type: 'threshold', scheme: 'blue', domain: [3.4, 3.9, 4.4, 4.9] });
    expect(range).toHaveLength(5);
    expect(range?.every((color) => typeof color === 'string')).toBe(true);
  });

  it('writes equal steps over values with no spread as one quantize class, having no ranges to cut', () => {
    const map = rateMap('blue');
    const flat = { ...map, data: map.data.map((row) => ({ ...row, Rate: 4 })) };

    expect(
      splitRange(writeColorScale(flat, { mode: 'stepped', method: 'equal', classes: 4 })).rest,
    ).toEqual({ type: 'quantize', scheme: 'blue' });
  });

  it('writes quantile steps as threshold breaks at equal counts of the colored values, one color per class', () => {
    const { rest, range } = splitRange(
      writeColorScale(rateMap('green'), { mode: 'stepped', method: 'quantile', classes: 7 }),
    );

    expect(rest).toEqual({
      type: 'threshold',
      scheme: 'green',
      domain: [3.15714285714, 3.41428571429, 3.7, 4, 4.37142857143, 4.88571428571],
    });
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
    ).toEqual({ type: 'linear', scheme: 'redBlue', domain: [2.9, 5.4], domainMid: 4 });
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
      domain: [2.9, 5.4],
    });
    expect(
      splitRange(writeColorScale(stepped, { mode: 'stepped', method: 'equal', classes: 3 })).rest,
    ).toEqual({ type: 'threshold', scheme: 'redBlue', domain: [3.73333333333, 4.56666666667] });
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

  it('reads a scale with no type as the five equal steps OpenChart asks for, which its round breaks may not draw', () => {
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
    // Over the four states alone (2.9 to 5.4) OpenChart's round breaks are 3, 4 and 5: four steps.
    // Refine's caption states the drawn count beside the five asked for.
    const legend = compileGeoMap(withScale(undefined), {
      width: 640,
      height: 360,
    }).continuousLegend;
    expect([legend?.mode, legend?.ticks.map(({ value }) => value)]).toEqual(['binned', [3, 4, 5]]);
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

describe('equal ranges', () => {
  const widths = { width: 640, height: 360 };

  /** The classes the compiled map's legend draws and the break under each class edge. */
  function drawn(map: GeoMapSpec) {
    const legend = compileGeoMap(map, widths).continuousLegend;
    return { classes: legend?.bins.length, breaks: legend?.ticks.map(({ value }) => value) };
  }

  it.each([4, 7, 9])('draws exactly %i classes, where quantize rounds them to fewer', (classes) => {
    const map = writeColorScale(rateMap('blue'), { mode: 'stepped', method: 'equal', classes });
    const breaks = map.encoding.color?.scale?.domain;

    expect(drawn(map)).toEqual({ classes, breaks });
    expect(breaks).toHaveLength(classes - 1);
  });

  it('reads as custom breaks once the rows change under them, and as equal ranges before', () => {
    const map = writeColorScale(rateMap('blue'), { mode: 'stepped', method: 'equal', classes: 4 });
    expect(readColorScale(map)).toEqual({ mode: 'stepped', method: 'equal', classes: 4 });

    const changed = { ...map, data: [...map.data, { State: 'Ohio', Rate: 9, 'Region id': '39' }] };
    expect(readColorScale(changed)).toEqual({
      mode: 'stepped',
      method: 'custom',
      breaks: [3.525, 4.15, 4.775],
    });
  });

  it('reads breaks a millionth of the span off the equal ones as equal ranges, and further off as custom', () => {
    const scale = (domain: number[]) =>
      writeColorScale(rateMap('blue'), { mode: 'stepped', method: 'custom', breaks: domain });

    // The colored values span 2.5, so a millionth of it is 0.0000025.
    expect(readColorScale(scale([3.525002, 4.15, 4.775]))).toEqual({
      mode: 'stepped',
      method: 'equal',
      classes: 4,
    });
    expect(readColorScale(scale([3.525003, 4.15, 4.775]))).toEqual({
      mode: 'stepped',
      method: 'custom',
      breaks: [3.525003, 4.15, 4.775],
    });
  });
});

describe('recolorColorScale', () => {
  /** Each region's class in the compiled map, by feature id. */
  function classesOf(map: GeoMapSpec) {
    return compileGeoMap(map, { width: 640, height: 360 }).features.map(
      ({ id, binIndex }) => `${id}:${binIndex}`,
    );
  }

  it('keeps every class and break of each stepped scale and redraws its colors', () => {
    for (const model of MODELS.map(({ model }) => model).filter(({ mode }) => mode === 'stepped')) {
      const scheme = 'midpoint' in model ? 'brownTeal' : 'green';
      const before = writeColorScale(rateMap('midpoint' in model ? 'redBlue' : 'blue'), model);
      const after = recolorColorScale(before, scheme);
      const { range: beforeRange, ...beforeRest } = scaleOf(before) ?? {};
      const { range: afterRange, ...afterRest } = scaleOf(after) ?? {};

      expect(afterRest).toEqual({ ...beforeRest, scheme });
      expect(afterRange).toHaveLength(beforeRange?.length ?? 0);
      expect(afterRange).not.toEqual(beforeRange);
      expect(classesOf(after)).toEqual(classesOf(before));
    }
  });
});

describe('recolorColorScale on a scale OpenChart classes itself', () => {
  it('keeps a scale with no type without a range, so every region keeps its class', () => {
    const map = rateMap('blue');
    const color = map.encoding.color;
    if (!color) throw new Error('Expected a color channel.');
    const legacy = {
      ...map,
      encoding: { ...map.encoding, color: { field: 'Rate', type: 'quantitative' as const } },
    };
    const classes = (spec: GeoMapSpec) =>
      compileGeoMap(spec, { width: 640, height: 360 }).features.map(({ id, binIndex, fill }) => ({
        id,
        binIndex,
        fill,
      }));

    const recolored = recolorColorScale(legacy, 'green');

    expect(recolored.encoding.color).toEqual({
      field: 'Rate',
      type: 'quantitative',
      scale: { scheme: 'green' },
    });
    expect(classes(recolored).map(({ id, binIndex }) => ({ id, binIndex }))).toEqual(
      classes(legacy).map(({ id, binIndex }) => ({ id, binIndex })),
    );
    expect(classes(recolored).map(({ fill }) => fill)).not.toEqual(
      classes(legacy).map(({ fill }) => fill),
    );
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

    const equal = binned({ mode: 'stepped', method: 'equal', classes: 4 });
    expect([equal?.mode, equal?.bins.length]).toEqual(['binned', 4]);
    const quantile = binned({ mode: 'stepped', method: 'quantile', classes: 3 });
    expect([quantile?.mode, quantile?.bins.length]).toEqual(['binned', 3]);
    const custom = binned({ mode: 'stepped', method: 'custom', breaks: [3, 4, 5.5] });
    expect([custom?.mode, custom?.bins.length]).toEqual(['binned', 4]);
  });
});
