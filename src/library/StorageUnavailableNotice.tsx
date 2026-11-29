/** The standing condition shown when this browser cannot keep charts. */

import type { JSX } from 'react';
import { Notice } from '../ui';

/** Props for {@link StorageUnavailableNotice}. */
export interface StorageUnavailableNoticeProps {
  /** The store's reason, which already ends with the next step. */
  reason: string;
}

const LEAD = 'This browser is not keeping charts. ';

/**
 * A warning banner, not a live alert: the condition holds for the whole visit,
 * so it is not announced again on every mount.
 */
export function StorageUnavailableNotice({ reason }: StorageUnavailableNoticeProps): JSX.Element {
  return (
    <Notice tone="warning" isLive={false} title="This browser is not keeping charts">
      {reason.startsWith(LEAD) ? reason.slice(LEAD.length) : reason}
    </Notice>
  );
}
