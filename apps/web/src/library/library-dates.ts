/** Turns the library's Edited choices into inclusive local-time bounds on a chart's edit time. */
import type { EditedPeriod } from './query';

/** Inclusive millisecond bounds. A period nothing can satisfy has `from` after `to`. */
export interface EditedBounds {
  from: number;
  to: number;
}

/** A custom range was not written as two calendar dates, such as `2026-03-09`. */
export class InvalidDateRangeError extends Error {
  override name = 'InvalidDateRangeError';
}

const RANGE_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const WEEK_DAYS = 7;
const MONTH_DAYS = 30;

/** Moves a local time by whole calendar days, keeping the clock time across daylight saving. */
function shiftedDays(at: number, days: number): Date {
  const moved = new Date(at);
  moved.setDate(moved.getDate() + days);
  return moved;
}

/**
 * The first moment of a local calendar day written as `YYYY-MM-DD`.
 * @throws {InvalidDateRangeError} When the text is not a real calendar date.
 */
function startOfDay(text: string): Date {
  const parts = RANGE_DAY.exec(text);
  if (parts) {
    const [year, month, day] = [Number(parts[1]), Number(parts[2]) - 1, Number(parts[3])];
    const date = new Date(year, month, day);
    if (date.getFullYear() === year && date.getMonth() === month && date.getDate() === day)
      return date;
  }
  throw new InvalidDateRangeError(
    `Write the dates as year-month-day, such as 2026-03-09. "${text}" is not a date.`,
  );
}

/**
 * The edit times a period accepts. Past periods end at `now`; a range covers both of its days
 * from their first to their last millisecond in the viewer's time zone.
 * @throws {InvalidDateRangeError} When a custom range holds a date that does not exist.
 */
export function editedBounds(period: EditedPeriod, now: number): EditedBounds {
  if (typeof period === 'object') {
    const lastDay = startOfDay(period.to);
    return {
      from: startOfDay(period.from).getTime(),
      to: shiftedDays(lastDay.getTime(), 1).getTime() - 1,
    };
  }
  switch (period) {
    case 'today': {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      return { from: start.getTime(), to: now };
    }
    case 'week':
      return { from: shiftedDays(now, -WEEK_DAYS).getTime(), to: now };
    case 'month':
      return { from: shiftedDays(now, -MONTH_DAYS).getTime(), to: now };
    case 'year': {
      const start = new Date(now);
      start.setFullYear(start.getFullYear() - 1);
      return { from: start.getTime(), to: now };
    }
    case 'older':
      return { from: Number.NEGATIVE_INFINITY, to: shiftedDays(now, -MONTH_DAYS).getTime() - 1 };
  }
}
