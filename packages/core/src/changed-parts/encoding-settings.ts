/** The settings on a chart's encoding channels: which columns they read and how they are drawn. */
import type { AreaEncoding, BarEncoding, ChartSpec, Encoding } from '@opendata-ai/openchart-core';
import { isPlainObject } from '../project-format/fields';
import { type KeyOf, type KeyPart, type Setting, settingsByKey } from './settings';

type ChannelName = KeyOf<Encoding> | KeyOf<AreaEncoding> | KeyOf<BarEncoding>;
type Channel = Record<string, unknown>;

/** What a channel reads from the rows, and the options that belong to one part on any channel. */
const SHARED_KEYS = {
  field: 'columns',
  type: 'columns',
  aggregate: 'columns',
  bin: 'columns',
  timeUnit: 'columns',
  interval: 'columns',
  // Stacked, grouped and share of total are different gallery types.
  stack: 'type',
  legend: 'legend',
  highlight: 'highlight',
} as const satisfies Record<string, KeyPart>;

/** The channels that are one setting: which columns split, order or describe the chart. */
const WHOLE_CHANNELS = {
  facet: 'columns',
  row: 'columns',
  column: 'columns',
  detail: 'columns',
  order: 'columns',
  time: 'columns',
  tooltip: 'labels',
  text: 'labels',
  description: 'alt',
  key: 'follows',
} as const satisfies Partial<Record<ChannelName, KeyPart>>;

/** The channels whose columns and looks are separate parts, with the part their looks belong to. */
const LOOKS = {
  x: 'axis:x',
  x2: 'axis:x',
  y: 'axis:y',
  y2: 'axis:y',
  color: 'colors',
  opacity: 'colors',
  size: 'other',
  strokeDash: 'other',
  angle: 'other',
  theta: 'labels',
} as const satisfies Record<Exclude<ChannelName, keyof typeof WHOLE_CHANNELS>, KeyPart>;

/** The scale, axis and format options, which belong to the part the channel is drawn as. */
const LOOK_KEYS = ['axis', 'scale', 'sort', 'title', 'format', 'value', 'condition', 'sizeUnit'];

/** A color channel's own words are what its legend shows. */
const COLOR_LEGEND_KEYS = { title: 'legend', format: 'legend', sort: 'legend' } as const;

function channelKeys(name: keyof typeof LOOKS): Record<string, KeyPart> {
  return {
    ...Object.fromEntries(LOOK_KEYS.map((key) => [key, LOOKS[name]])),
    ...SHARED_KEYS,
    ...(name === 'color' && COLOR_LEGEND_KEYS),
  };
}

/** `axis: null` hides an axis as `axis: false` does. */
function withOneHiddenAxis(channel: Channel): Channel {
  return channel.axis === null ? { ...channel, axis: false } : channel;
}

/** The axis whose column the color channel repeats, so each bar is painted by its own name or value. */
function paintedAxis(encoding: Channel): 'x' | 'y' | undefined {
  const { color } = encoding;
  if (!isPlainObject(color) || typeof color.field !== 'string') return undefined;
  return (['x', 'y'] as const).find((axis) => {
    const channel = encoding[axis];
    return isPlainObject(channel) && channel.field === color.field;
  });
}

/** Where {@link encodingSettings} files a color channel that repeats an axis's column. */
export const PAINTED_AXIS = 'paintedAxis';

/**
 * A color channel. One that repeats an axis's column splits nothing, so it is a color choice and
 * not a column choice, and the legend it turns off was never there.
 */
function colorSettings(encoding: Channel, path: string): Setting[] {
  const settings = settingsByKey(encoding.color, channelKeys('color'), `${path}.color`);
  const axis = paintedAxis(encoding);
  if (!axis) return settings;
  return [
    ...settings.filter(
      ({ part, value }) => part !== 'columns' && !(part === 'legend' && value === null),
    ),
    { part: 'colors', path: `${path}.color.${PAINTED_AXIS}`, value: axis },
  ];
}

/** Every setting in `encoding`, a chart's or a breakpoint's. A channel with no known name is `other`. */
export function encodingSettings(
  encoding: ChartSpec['encoding'] | undefined,
  path: string,
): Setting[] {
  if (!isPlainObject(encoding)) return [];
  const { color: _color, ...others } = encoding;
  const { looks, whole } = Object.entries(others).reduce<{ looks: Setting[]; whole: Channel }>(
    (split, [name, channel]) => {
      if (Object.hasOwn(LOOKS, name) && isPlainObject(channel)) {
        const keys = channelKeys(name as keyof typeof LOOKS);
        split.looks.push(...settingsByKey(withOneHiddenAxis(channel), keys, `${path}.${name}`));
      } else split.whole[name] = channel;
      return split;
    },
    { looks: [], whole: {} },
  );
  return [
    ...looks,
    ...colorSettings(encoding, path),
    ...settingsByKey(whole, WHOLE_CHANNELS, path),
  ];
}
