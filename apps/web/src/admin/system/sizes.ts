/** Formats decimal storage sizes and local server timestamps. */
import { memberDate, memberTime } from '../member-times';

/** Labels byte counts, carrying rounded values into the next decimal unit. */
export function bytesLabel(bytes: number): string {
  if (bytes < 1000) return `${bytes} bytes`;
  if (Math.round(bytes / 1e3) < 1000) return `${Math.round(bytes / 1e3)} KB`;
  if (Math.round(bytes / 1e6) < 1000) return `${Math.round(bytes / 1e6)} MB`;
  if (Number((bytes / 1e9).toFixed(1)) < 1000) return `${Number((bytes / 1e9).toFixed(1))} GB`;
  return `${Number((bytes / 1e12).toFixed(1))} TB`;
}

/** Labels elapsed uptime in whole minutes, hours or days. */
export function uptimeLabel(startedAt: number, now: number): string {
  const minutes = Math.floor((now - startedAt) / 60_000);
  const [value, unit] =
    minutes < 60
      ? [minutes, 'minute']
      : minutes < 1440
        ? [Math.floor(minutes / 60), 'hour']
        : [Math.floor(minutes / 1440), 'day'];
  return `${value} ${unit}${value === 1 ? '' : 's'}`;
}

/** Labels a past timestamp relative to the local calendar date.
 * @throws RangeError when a timestamp cannot be formatted as a date.
 */
export function pastLabel(timestamp: number, now: number): string {
  const date = new Date(timestamp).toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const day =
    date === new Date(now).toDateString()
      ? 'today'
      : date === yesterday.toDateString()
        ? 'yesterday'
        : `on ${memberDate(timestamp, now)}`;
  return `${day} at ${memberTime(timestamp)}`;
}
