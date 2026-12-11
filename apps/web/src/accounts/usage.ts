/** Validates the weekly assistant usage returned by the accounts API. */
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
