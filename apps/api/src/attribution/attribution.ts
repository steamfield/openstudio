/** Accounts attribution contract; phase 5 lane a supplies the implementation. */
import type { SqlDatabase } from '../db/sqlite';
import type { Logger } from '../logging';
import type { RouteStore } from '../routes/charts';

export interface Attribution {
  /** A store bound to one member: records their puts, adds createdBy/updatedBy to every meta it returns (StaleWriteError.current included), keeps that member's own assistant record. */
  storeFor(inner: RouteStore, memberId: string): RouteStore;
  /** Deletes chart_author and chart_assistant rows whose chartId is not in liveIds. */
  prune(liveIds: ReadonlySet<string>): void;
}

/** Creates the accounts attribution service.
 * @throws Error when either stub method is called before lane a is implemented.
 */
export function createAttribution(_db: SqlDatabase, _options: { logger: Logger }): Attribution {
  return {
    storeFor() {
      throw new Error('Not implemented: phase 5 lane a');
    },
    prune() {
      throw new Error('Not implemented: phase 5 lane a');
    },
  };
}
