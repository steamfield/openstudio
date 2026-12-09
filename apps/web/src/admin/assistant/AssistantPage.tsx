/** Composes assistant settings and usage with a shared save revision. */
import { useState } from 'react';
import type { AccountsApi } from '../../accounts/api';
import { AssistantSettings } from './settings/AssistantSettings';
import { AssistantUsage } from './usage/AssistantUsage';

/** Reloads usage after settings are saved. */
export function AssistantPage({ api }: { api: AccountsApi }) {
  const [saved, setSaved] = useState(0);
  return (
    <>
      <AssistantSettings api={api} onSaved={() => setSaved((n) => n + 1)} />
      <AssistantUsage api={api} saved={saved} />
    </>
  );
}
