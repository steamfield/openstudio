/** Validates and formats the member's weekly assistant usage. */
import { isPlainObject } from '@openstudio/core/project-format/fields';

/** The member report shared by account and provider menus. */
export interface MemberUsage {
  weekStart: number;
  resetsAt: number;
  spentUsd: number;
  limitUsd: number | null;
  inputTokens: number;
  outputTokens: number;
  turns: number;
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Checks the member usage fields required by the account and provider menus. */
export function isUsage(value: unknown): value is MemberUsage {
  return (
    isPlainObject(value) &&
    finite(value.weekStart) &&
    finite(value.resetsAt) &&
    finite(value.spentUsd) &&
    (value.limitUsd === null || finite(value.limitUsd)) &&
    finite(value.inputTokens) &&
    finite(value.outputTokens) &&
    finite(value.turns)
  );
}

/** Formats tokens with compact thousands and millions. */
export function tokenCount(tokens: number): string {
  if (tokens < 1000) return String(tokens);
  if (tokens < 999500) return `${Math.round(tokens / 1000)}k`;
  return `${Number((tokens / 1000000).toFixed(2))}M`;
}

/** Returns the cost line and the applicable weekly-budget explanation. */
export function usageLines(usage: MemberUsage): string[] {
  const { spentUsd: spent, limitUsd: limit } = usage;
  const tokens = tokenCount(usage.inputTokens + usage.outputTokens);
  const cost = `This week: $${spent.toFixed(2)}`;
  if (limit === null)
    return [cost, `No weekly limit. ${tokens} tokens. The week starts again Monday 00:00 UTC.`];
  const first = `${cost} of $${limit.toFixed(2)}`;
  if (spent >= limit)
    return [
      first,
      `${tokens} tokens this week.`,
      "You've used this week's assistant budget. It resets Monday 00:00 UTC.",
    ];
  if (spent >= 0.8 * limit)
    return [
      first,
      `$${(limit - spent).toFixed(2)} left, ${tokens} tokens. Resets Monday 00:00 UTC.`,
    ];
  return [first, `${tokens} tokens. Resets Monday 00:00 UTC.`];
}
