/** Derives labels and the two-week model report from the server's usage records. */
import type { AllowedModel, ModelUsage, WorkspaceAssistantUsage } from '../../../accounts/api';

/** A member's row in the workspace report. */
export type UsageMember = WorkspaceAssistantUsage['members'][number];

/** Resolves a historical model against the current allowlist. */
export function modelLabel(model: ModelUsage, models: AllowedModel[]): string {
  return (
    models.find((item) => item.provider === model.provider && item.id === model.model)?.label ??
    model.model
  );
}

/** Formats the week's Monday in UTC regardless of the browser's time zone.
 * @throws RangeError when weekStart is not a valid timestamp.
 */
export function weekDate(weekStart: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(weekStart);
}

/** Computes a bounded whole percentage, including an exhausted zero budget. */
export function limitPercent(spent: number, limit: number): number {
  return limit === 0 ? 100 : Math.min(100, Math.round((spent / limit) * 100));
}

/** Joins active model usage across both weeks, then orders by member and model label. */
export function modelRows(
  current: WorkspaceAssistantUsage,
  previous: WorkspaceAssistantUsage | null,
  models: AllowedModel[],
) {
  const rows = new Map<
    string,
    {
      key: string;
      name: string;
      label: string;
      current?: ModelUsage;
      previous?: ModelUsage;
    }
  >();
  const reports: ['previous' | 'current', WorkspaceAssistantUsage | null][] = [
    ['previous', previous],
    ['current', current],
  ];
  for (const [period, report] of reports) {
    for (const member of report?.members ?? []) {
      for (const usage of member.models) {
        if (!usage.spentUsd && !usage.inputTokens && !usage.outputTokens) continue;
        const key = JSON.stringify([member.memberId, usage.provider, usage.model]);
        const row = rows.get(key) ?? { key, name: member.name, label: modelLabel(usage, models) };
        row.name = member.name;
        row[period] = usage;
        rows.set(key, row);
      }
    }
  }
  return [...rows.values()].sort(
    (a, b) =>
      a.name.localeCompare(b.name) || a.label.localeCompare(b.label) || a.key.localeCompare(b.key),
  );
}
