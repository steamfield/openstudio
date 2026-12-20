/** Composes the admin's weekly member limits and two-week model usage report. */
import type { AccountsApi } from '../../../accounts/api';
import { Loading, Notice, useLoadingTransition } from '../../../ui';
import { MembersUsage } from './MembersUsage';
import { ModelUsage } from './ModelUsage';
import { weekDate } from './usage-report';
import { useUsage } from './use-usage';

/** Reloads workspace usage and labels whenever assistant settings are saved. On a role refusal
 * it renders nothing, because the settings above it show that refusal once for the page.
 * @throws RangeError when the server supplies an invalid week timestamp.
 */
export function AssistantUsage({ api, saved }: { api: AccountsApi; saved: number }) {
  const { data, error, forbidden, reload, failure, clearError } = useUsage(api, saved);
  const loading = useLoadingTransition(!data && !error);
  if (forbidden) return null;
  return (
    <section aria-label="Usage" className="grid gap-4 py-4">
      <h2 className="type-heading">Usage</h2>
      {error && <Notice tone="danger" title={error} />}
      {loading.visible && (
        <Loading label="Loading assistant usage" layout="table" transition={loading.props} />
      )}
      {data && !loading.visible && (
        <>
          <p className="type-body text-ink-2">
            This week, from Monday {weekDate(data.current.weekStart)}: $
            {data.current.members.reduce((sum, member) => sum + member.spentUsd, 0).toFixed(2)}{' '}
            spent across the workspace. Resets Monday 00:00 UTC.
          </p>
          <MembersUsage
            members={data.current.members}
            models={data.settings.models}
            defaultLimit={data.settings.defaultWeeklyLimitUsd}
            api={api}
            reload={reload}
            failure={failure}
            clearError={clearError}
          />
          <ModelUsage {...data} />
        </>
      )}
    </section>
  );
}
