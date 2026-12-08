/** Reserves the disk warning surface for its phase 9 lane. */
import type { AccountsApi } from '../../accounts/api';

/** Mounts the lane's public component contract. */
export function DiskBanner(_props: { api: AccountsApi }) {
  return <h2 className="type-heading">Disk banner</h2>;
}
