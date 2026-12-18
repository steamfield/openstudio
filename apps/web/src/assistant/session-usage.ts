/** Aggregates provider reports for the active conversation, separate from the weekly bill. */
import type { ReplyEvent } from '@openstudio/assistant/loop';
import { tokenCount } from './usage-words';

/** Reported totals and the number of rounds covered by each measure. */
export interface SessionUsage {
  inputTokens: number;
  outputTokens: number;
  costUsd?: number;
  rounds: number;
  pricedRounds: number;
  missingRounds?: number;
}

const count = (n: number) => Number.isSafeInteger(n) && n >= 0;

/** Adapters use two zero counts when the provider omitted usage. Keep that gap visible. */
export function addUsage(
  previous: SessionUsage | undefined,
  report: Extract<ReplyEvent, { type: 'usage' }>,
): SessionUsage {
  const before = previous ?? { inputTokens: 0, outputTokens: 0, rounds: 0, pricedRounds: 0 };
  const { inputTokens, outputTokens, costUsd } = report;
  const tokens = inputTokens + outputTokens;
  const valid =
    count(inputTokens) &&
    count(outputTokens) &&
    tokens > 0 &&
    count(before.inputTokens + before.outputTokens + tokens);
  const cost = (before.costUsd ?? 0) + (costUsd ?? 0);
  const priced =
    costUsd !== undefined &&
    Number.isFinite(costUsd) &&
    costUsd >= 0 &&
    Number.isFinite(cost) &&
    (valid || costUsd > 0);
  return {
    ...before,
    rounds: before.rounds + 1,
    ...(valid
      ? {
          inputTokens: before.inputTokens + inputTokens,
          outputTokens: before.outputTokens + outputTokens,
        }
      : { missingRounds: (before.missingRounds ?? 0) + 1 }),
    ...(priced && { costUsd: cost, pricedRounds: before.pricedRounds + 1 }),
  };
}

function dollars(cost: number) {
  if (cost === 0) return '$0';
  if (cost < 0.001) return '<$0.001';
  return `$${cost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}

/** Keep incomplete prices in the breakdown, where their coverage fits. */
export function usageSummary(usage?: SessionUsage) {
  if (!usage) return;
  const total = usage.inputTokens + usage.outputTokens;
  const tokens = total < 10000 ? total.toLocaleString('en-US') : tokenCount(total);
  const parts = [];
  if (total)
    parts.push(
      `${tokens} ${total === 1 ? 'token' : 'tokens'}${usage.missingRounds ? ' reported' : ''}`,
    );
  if (usage.costUsd !== undefined && usage.pricedRounds === usage.rounds)
    parts.push(dollars(usage.costUsd));
  return parts.join(' · ') || undefined;
}

/** Exact token counts and the scope of any reported cost for the provider menu. */
export function usageDetails(usage: SessionUsage) {
  const { inputTokens, outputTokens, costUsd, rounds, pricedRounds, missingRounds } = usage;
  const lines = [];
  if (inputTokens + outputTokens)
    lines.push(
      `${inputTokens.toLocaleString('en-US')} input · ${outputTokens.toLocaleString('en-US')} output`,
    );
  if (missingRounds)
    lines.push(`Usage missing for ${missingRounds} ${missingRounds === 1 ? 'round' : 'rounds'}`);
  if (costUsd === undefined) lines.push('Cost unavailable');
  else if (pricedRounds === rounds) lines.push(dollars(costUsd));
  else lines.push(`${dollars(costUsd)} reported for ${pricedRounds} of ${rounds} rounds`);
  return lines;
}
