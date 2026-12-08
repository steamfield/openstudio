/** Computes UTC usage periods and converts dollars to integer microdollars. */
/** Milliseconds in one UTC day. */
export const DAY_MS = 86_400_000;
/** Milliseconds in one fixed seven-day week. */
export const WEEK_MS = 7 * DAY_MS;
/** Returns the UTC midnight at or before a timestamp. */
export function dayStart(now: number): number {
  return Math.floor(now / DAY_MS) * DAY_MS;
}
/** Returns the latest Monday at 00:00 UTC. */
export function weekStart(now: number): number {
  const day = dayStart(now);
  return day - ((new Date(day).getUTCDay() + 6) % 7) * DAY_MS;
}
/** Returns the next Monday at 00:00 UTC. */
export function weekResetsAt(now: number): number {
  return weekStart(now) + WEEK_MS;
}
/** Prices a turn in microdollars, rounding once after adding both token costs. */
export function turnCostMicros(
  usage: { inputTokens: number; outputTokens: number },
  price: { inputPrice: number; outputPrice: number },
): number {
  return Math.round(usage.inputTokens * price.inputPrice + usage.outputTokens * price.outputPrice);
}
/** Converts dollars to the nearest whole microdollar. */
export function microsFromUsd(usd: number): number {
  return Math.round(usd * 1_000_000);
}
/** Converts stored microdollars to dollars. */
export function usdFromMicros(micros: number): number {
  return micros / 1_000_000;
}
