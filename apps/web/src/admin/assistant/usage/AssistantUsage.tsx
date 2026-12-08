/** Reserves the Usage surface for its phase 9 lane. */
import type { AccountsApi } from '../../../accounts/api';

/** Mounts the lane's public component contract. */
export function AssistantUsage(_props: { api: AccountsApi; saved: number }) {
  return <h2 className="type-heading">Usage</h2>;
}
