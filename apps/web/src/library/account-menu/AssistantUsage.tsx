/** Reads and displays the signed-in member's weekly workspace assistant usage. */
import { ForbiddenError, SignedOutError } from '@openstudio/library/errors';
import { useEffect, useState } from 'react';
import type { AccountsApi } from '../../accounts/api';
import type { MemberUsage } from '../../accounts/usage';
import { usageLines } from '../../assistant/usage-words';
import { Meter, Skeleton, useLoadingTransition, Working } from '../../ui';

const FOOTER = 'grid min-h-28 w-78 content-start border-line border-t px-3 py-2';

/** Keep usage below the actions so a late answer never moves a menu item. */
export function AssistantUsage({ api }: { api: AccountsApi }) {
  const [loading, setLoading] = useState(true);
  const opening = useLoadingTransition(loading);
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
      } finally {
        if (active) setLoading(false);
      }
    }
    void read();
    return () => {
      active = false;
    };
  }, [api]);
  if (opening.visible)
    return (
      <div {...opening.props} className={`loading-transition gap-2 ${FOOTER}`}>
        <Working label="Loading assistant usage" />
        <Skeleton className="h-3 w-1/3" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-2/3" />
      </div>
    );
  if (!usage) return null;
  const [first, ...remaining] = usageLines(usage);
  const percent =
    usage.limitUsd === 0
      ? 100
      : Math.min(100, Math.round((usage.spentUsd / (usage.limitUsd ?? 1)) * 100));
  return (
    <section aria-label="Assistant usage" className={`fade-in gap-1 ${FOOTER}`}>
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
    </section>
  );
}
