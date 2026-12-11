/** Reads and displays the signed-in member's weekly workspace assistant usage. */
import { ForbiddenError, SignedOutError } from '@openstudio/library/errors';
import { useEffect, useState } from 'react';
import type { AccountsApi } from '../../accounts/api';
import type { MemberUsage } from '../../accounts/usage';
import { usageLines } from '../../assistant/usage-words';
import { Meter } from '../../ui';

/** Omits optional usage while loading, disabled or unavailable, logging unexpected failures once. */
export function AssistantUsage({ api }: { api: AccountsApi }) {
  const [usage, setUsage] = useState<MemberUsage>();
  useEffect(() => {
    let active = true;
    async function read() {
      try {
        const config = await api.assistantConfig();
        if (!active || !config.enabled) return;
        const value = await api.myAssistantUsage();
        if (active) setUsage(value);
      } catch (cause) {
        if (active && !(cause instanceof ForbiddenError) && !(cause instanceof SignedOutError))
          console.warn('Could not read assistant usage.', cause);
      }
    }
    void read();
    return () => {
      active = false;
    };
  }, [api]);
  if (!usage) return null;
  const [first, ...remaining] = usageLines(usage);
  const percent =
    usage.limitUsd === 0
      ? 100
      : Math.min(100, Math.round((usage.spentUsd / (usage.limitUsd ?? 1)) * 100));
  return (
    <div className="mt-2 grid w-72 gap-1 border-line border-t pt-2">
      <p className="type-label-strong text-ink">Assistant</p>
      <p className="type-caption text-ink">{first}</p>
      {usage.limitUsd !== null && (
        <Meter label={`${percent}% of this week's limit`} value={percent} />
      )}
      {remaining.map((line) => (
        <p key={line} className="type-caption text-muted">
          {line}
        </p>
      ))}
    </div>
  );
}
