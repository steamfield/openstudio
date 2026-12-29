/** Decides whether a chart's rows may be sent, and what the author sees beside Send. */
import { ROWS_BLOCKED } from './assistant-copy';

/** Everything that can allow or withhold the open chart's rows. */
export interface RowSources {
  /** Why the workspace withholds rows now, when it does. */
  restriction?: string;
  /** The author shared rows with this one reply. */
  grant?: boolean;
  /** The chart's saved choice. */
  saved: boolean;
}

/** The outcome shown beside Send. */
export interface RowSharing {
  state: 'off' | 'chart' | 'public' | 'blocked';
  /** Whether a request made now carries row values. */
  send: boolean;
}

/** Workspace policy comes first, then a one-reply grant, then the chart's choice. @throws Never. */
export function resolveRows({ restriction, grant, saved }: RowSources): RowSharing {
  if (restriction) return { state: restriction === ROWS_BLOCKED ? 'blocked' : 'off', send: false };
  return { state: saved ? 'chart' : 'off', send: grant ?? saved };
}
