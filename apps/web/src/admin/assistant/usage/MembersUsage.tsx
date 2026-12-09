/** Displays cost-first member usage with one inline limit editor. */
import { useState } from 'react';
import type { AccountsApi, AllowedModel } from '../../../accounts/api';
import { tokenCount } from '../../../assistant/usage-words';
import { Button, Meter } from '../../../ui';
import { LimitEditor } from './LimitEditor';
import { limitPercent, modelLabel, type UsageMember } from './usage-report';

/** Lists members in the server's spend order and reconciles limit edits with fresh usage. */
export function MembersUsage({
  members,
  models,
  defaultLimit,
  api,
  reload,
  failure,
  clearError,
}: {
  members: UsageMember[];
  models: AllowedModel[];
  defaultLimit: number | null;
  api: AccountsApi;
  reload: () => Promise<void>;
  failure: (cause: unknown) => Promise<void>;
  clearError: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const useDefault = async (memberId: string) => {
    setBusy(true);
    clearError();
    try {
      await api.clearMemberLimit(memberId);
      await reload();
    } catch (cause) {
      await failure(cause);
    } finally {
      setBusy(false);
    }
  };
  return (
    <table aria-label="Usage" className="type-body w-full table-fixed text-left">
      <thead className="type-body-strong border-b border-line-strong">
        <tr>
          <th scope="col" className="w-1/12 py-2 pr-2">
            Member
          </th>
          <th scope="col" className="w-1/5 py-2 pr-2">
            Mostly uses
          </th>
          <th scope="col" className="w-1/12 py-2 pr-2 text-right">
            This week
          </th>
          <th scope="col" className="w-1/12 py-2 pr-3 text-right">
            Tokens
          </th>
          <th scope="col" className="w-1/5 py-2 pr-2">
            Weekly limit
          </th>
          <th scope="col" className="w-1/12 py-2 pr-3">
            Used
          </th>
          <th scope="col" className="py-2">
            Actions
          </th>
        </tr>
      </thead>
      <tbody>
        {members.map((member) => (
          <tr key={member.memberId} className="border-b border-line">
            <td className="py-3 pr-2">
              <span className="block truncate" title={member.name}>
                {member.name}
              </span>
            </td>
            <td className="py-3 pr-2">
              {member.models[0] ? modelLabel(member.models[0], models) : ''}
            </td>
            <td className="type-data py-3 pr-2 text-right">${member.spentUsd.toFixed(2)}</td>
            <td className="type-data py-3 pr-3 text-right">
              {tokenCount(member.inputTokens + member.outputTokens)}
            </td>
            {member.current && editing === member.memberId ? (
              <LimitEditor
                member={member}
                defaultLimit={defaultLimit}
                api={api}
                onSaved={async () => {
                  clearError();
                  await reload();
                }}
                onCancel={() => setEditing(null)}
                onFailure={failure}
              />
            ) : (
              <LimitCells
                member={member}
                busy={busy || editing !== null}
                edit={() => {
                  clearError();
                  setEditing(member.memberId);
                }}
                useDefault={() => {
                  void useDefault(member.memberId);
                }}
              />
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function LimitCells({
  member,
  busy,
  edit,
  useDefault,
}: {
  member: UsageMember;
  busy: boolean;
  edit: () => void;
  useDefault: () => void;
}) {
  const first = member.name.split(/\s+/)[0];
  const limit = member.limitUsd === null ? 'No limit' : `$${member.limitUsd.toFixed(2)}`;
  const suffix =
    member.limitSource === 'member' ? ` for ${first}` : member.limitUsd === null ? '' : ' default';
  const percent = member.limitUsd === null ? null : limitPercent(member.spentUsd, member.limitUsd);
  return (
    <>
      <td className="type-data py-3 pr-2">{member.current && `${limit}${suffix}`}</td>
      <td className="py-3 pr-3">
        {member.current && percent !== null && (
          <Meter label={`${percent}% of weekly limit`} value={percent} />
        )}
      </td>
      <td className="py-3">
        <div className="flex flex-wrap gap-2">
          {member.current && (
            <>
              {(member.limitSource === 'default' || member.limitUsd !== null) && (
                <Button variant="text" onPress={edit} isDisabled={busy}>
                  {member.limitSource === 'default' ? 'Set limit' : 'Change'}
                </Button>
              )}
              {member.limitSource === 'member' && (
                <Button variant="text" onPress={useDefault} isDisabled={busy}>
                  Use default
                </Button>
              )}
            </>
          )}
        </div>
      </td>
    </>
  );
}
