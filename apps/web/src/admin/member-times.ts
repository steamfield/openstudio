/** Formats member activity and one-time link deadlines in the browser's time zone. */
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Formats an en-GB day and month, including the year when it differs from now.
 * @throws RangeError when a timestamp cannot be formatted as a date.
 */
export function memberDate(timestamp: number, now: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    ...(new Date(timestamp).getFullYear() === new Date(now).getFullYear()
      ? {}
      : { year: 'numeric' }),
  }).format(timestamp);
}

/** Formats a local time using the 24-hour clock.
 * @throws RangeError when a timestamp cannot be formatted as a date.
 */
export function memberTime(timestamp: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(timestamp);
}

/** Labels the last session or agent activity, with elapsed bands before calendar dates.
 * @throws RangeError when a timestamp cannot be formatted as a date.
 */
export function lastActiveLabel(timestamp: number | null, now: number): string {
  if (timestamp === null) return 'Never';
  const elapsed = now - timestamp;
  if (elapsed < MINUTE) return 'Now';
  if (elapsed < HOUR) {
    const minutes = Math.floor(elapsed / MINUTE);
    return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`;
  }
  if (elapsed < DAY) {
    const hours = Math.floor(elapsed / HOUR);
    return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (new Date(timestamp).toDateString() === yesterday.toDateString()) return 'Yesterday';
  return memberDate(timestamp, now);
}

/** Labels the remaining invite lifetime, rounding up partial days and hours. */
export function inviteExpiryLabel(timestamp: number, now: number): string {
  const elapsed = Math.max(0, timestamp - now);
  const days = Math.ceil(elapsed / DAY);
  if (elapsed >= DAY) return `Expires in ${days} ${days === 1 ? 'day' : 'days'}`;
  const hours = Math.ceil(elapsed / HOUR);
  return `Expires in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
}

/** Labels a reset deadline relative to today's local calendar date.
 * @throws RangeError when a timestamp cannot be formatted as a date.
 */
export function expiryLabel(timestamp: number, now: number): string {
  const date = new Date(timestamp).toDateString();
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const day =
    date === new Date(now).toDateString()
      ? 'today'
      : date === tomorrow.toDateString()
        ? 'tomorrow'
        : `on ${memberDate(timestamp, now)}`;
  return `${day} at ${memberTime(timestamp)}`;
}
