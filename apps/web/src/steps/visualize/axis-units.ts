/** Units used by the editor's range and note inputs. Operations always receive data units. */
import { type ChartSpec, computeFieldFormatContext } from '@opendata-ai/openchart-core';
import { axisConfigOf } from '@openstudio/core/refine/readers';

const percent = new Intl.NumberFormat('en-US', {
  style: 'percent',
  useGrouping: false,
  maximumFractionDigits: 20,
});

/** Whether the axis multiplies fractions by 100. A literal suffix adds no scaling. */
export function shareAxis(chart: ChartSpec, axis: 'x' | 'y'): boolean {
  const channel = chart.encoding[axis];
  if (channel?.type !== 'quantitative') return false;
  const format =
    axisConfigOf(channel).format || (channel.stack === 'normalize' ? '.0%' : channel.format);
  if (!format) return false;
  if (format === 'percent') {
    const { extent } = computeFieldFormatContext(chart.data.map((row) => row[channel.field]));
    return !extent || Math.max(Math.abs(extent[0]), Math.abs(extent[1])) <= 1;
  }
  // D3's % and p types scale the value. A suffix after a different type does not.
  return /^(?:.[<>=^]|[<>=^])?[+\-( ]?[$#]?0?\d*,?(?:\.\d+)?~?[%p]/.test(format);
}

/** Displays a coordinate in the units used to type it. */
export function axisText(value: number, share: boolean): string {
  return share ? percent.format(value) : String(value);
}

/** Converts typed percentage points to a fraction, leaving invalid input for the operation's refusal. */
export function anchorInput(chart: ChartSpec, axis: 'x' | 'y', value: string): string {
  if (!shareAxis(chart, axis)) return value;
  const points = value.trim().replace(/%$/, '').trim();
  return points && Number.isFinite(Number(points)) ? String(Number(points) / 100) : value;
}
