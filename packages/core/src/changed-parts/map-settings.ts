/** The settings of a map spec. All but its colors, legend, size and motion are `map`. */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { type ColorScaleModel, readColorScale } from '../geography/color-scale';
import { measureValue } from '../geography/colored-rows';
import { cutsEqualRangesOfSome } from '../geography/equal-ranges';
import { sharedPointChannels } from '../geography/map-rows';
import type { GeographyRef } from '../geography/types';
import { isPlainObject } from '../project-format/fields';
import { STEP_BREAKS } from './compare';
import { DOCUMENT_KEYS } from './document-settings';
import { type KeyOf, type KeyPart, type Setting, settingsByKey } from './settings';

const MAP_KEYS = {
  ...DOCUMENT_KEYS,
  // `documentSettings` reads the kind of spec.
  type: 'split',
  encoding: 'split',
  points: 'split',
  lines: 'split',
  // `noteSettings` reads the notes of every kind of spec.
  callouts: 'split',
  geo: 'map',
  legend: 'legend',
  colorKey: 'legend',
  width: 'size',
  height: 'size',
  chromeLayout: 'size',
  playback: 'motion',
} as const satisfies Record<KeyOf<GeoMapSpec>, KeyPart>;

const COLOR_KEYS: ReadonlySet<string> = new Set(['scale', 'value']);

/** The channels of one layer: a color's scale is `colors`, any legend is `legend`, the rest `map`. */
function layerSettings(layer: object | undefined, path: string): Setting[] {
  return Object.entries(layer ?? {}).flatMap(([name, channel]): Setting[] => {
    if (!isPlainObject(channel)) return [{ part: 'map', path: `${path}.${name}`, value: channel }];
    return Object.entries(channel).map(([key, value]) => ({
      part:
        key === 'legend' ? 'legend' : name === 'color' && COLOR_KEYS.has(key) ? 'colors' : 'map',
      path: `${path}.${name}.${key}`,
      value,
    }));
  });
}

interface ReadScale {
  model: ColorScaleModel | undefined;
  /** Breaks that look like equal ranges of some rows, which an author could also have typed. */
  unsureBreaks?: number[];
}

/**
 * The scale's model. A saved map has no boundaries, so its breaks are read against every row, and
 * a total beside the regions would make equal ranges look like breaks an author typed.
 */
function colorModel(map: GeoMapSpec): ReadScale {
  const model = readColorScale(map);
  const field = map.encoding.color?.field;
  if (model?.mode !== 'stepped' || model.method !== 'custom' || !field) return { model };
  const values = map.data.flatMap((row) => measureValue(row[field]) ?? []);
  if (!cutsEqualRangesOfSome(values, model.breaks)) return { model };
  return {
    model: { mode: 'stepped', method: 'equal', classes: model.breaks.length + 1 },
    unsureBreaks: model.breaks,
  };
}

/**
 * The color scale an author chose. Its ends, and the breaks of equal steps, are worked out from
 * the rows, so new data or a place left off the map moves them without a color choice.
 */
function chosenColorScale(map: GeoMapSpec): unknown {
  const scale = map.encoding.color?.scale;
  const { model } = colorModel(map);
  if (!model) return scale;
  const { type, domain: _domain, domainMid: _midpoint, ...kept } = scale ?? {};
  return { ...kept, model, ...(model.mode === 'continuous' && { type }) };
}

function encodingOf(map: GeoMapSpec): object {
  const { color } = map.encoding;
  return color
    ? { ...map.encoding, color: { ...color, scale: chosenColorScale(map) } }
    : map.encoding;
}

/** A points layer without the rows it shares with the map, whose size scale follows those rows. */
function pointsOf(map: GeoMapSpec, geography: GeographyRef | undefined): object | undefined {
  const { points } = map;
  if (!points || !sharedPointChannels(map, geography)) return points;
  const { data: _rows, size, ...channels } = points;
  if (!size?.scale?.domain) return { ...channels, size };
  return { ...channels, size: { ...size, scale: { ...size.scale, domain: 'from the rows' } } };
}

/** Every setting in a map spec except its notes, theme and document texts. */
export function mapSettings(map: GeoMapSpec, geography: GeographyRef | undefined): Setting[] {
  return [
    ...settingsByKey(map, MAP_KEYS, 'spec'),
    ...layerSettings(encodingOf(map), 'spec.encoding'),
    { part: 'colors', path: STEP_BREAKS, value: colorModel(map).unsureBreaks },
    ...layerSettings(pointsOf(map, geography), 'spec.points'),
    ...layerSettings(map.lines, 'spec.lines'),
  ];
}
