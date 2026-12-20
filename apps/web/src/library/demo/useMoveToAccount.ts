/**
 * Runs Move to my account for one browser chart at a time per chart, keeps which charts are busy,
 * which copy failed and why, and marks a chart Moved only after the server confirmed the save.
 */
import type { StoreLocation } from '@openstudio/library/location';
import { useRef, useState } from 'react';
import { type LibrarySide, type MovedChart, moveChartToAccount } from './move-chart';
import { moveFailureDetail } from './move-failure';
import { addMovedMark, type MovedMarks, readMovedMarks } from './moved-marks';

/** One chart's failed copy, with the sentence shown for it. */
export interface MoveFailure {
  chartId: string;
  detail: string;
}

/** Who is signed in where, which keys the Moved marks. */
export interface MoveDestination {
  side: LibrarySide;
  location: Extract<StoreLocation, { kind: 'server' }>;
  memberId: string;
}

/** Copies browser charts to `to` and reports busy, moved and failed charts. */
export function useMoveToAccount(to: MoveDestination) {
  const { host } = to.location;
  const [marks, setMarks] = useState<MovedMarks>(() => readMovedMarks(host, to.memberId));
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [failure, setFailure] = useState<MoveFailure | null>(null);
  const [last, setLast] = useState<MovedChart | null>(null);
  // State updates land after the next render, so a second press in the same frame checks this.
  const destinations = useRef(new Map<string, string>());
  const running = useRef(new Set<string>());

  function setRunning(chartId: string, on: boolean) {
    if (on) running.current.add(chartId);
    else running.current.delete(chartId);
    setBusy(new Set(running.current));
  }

  async function move(from: LibrarySide, chartId: string) {
    if (running.current.has(chartId)) return;
    setRunning(chartId, true);
    setFailure(null);
    try {
      const moved = await moveChartToAccount(
        from,
        to.side,
        chartId,
        to.location,
        Date.now(),
        destinations.current,
      );
      setMarks((current) =>
        addMovedMark(host, to.memberId, current, chartId, moved.sourceRevision),
      );
      setLast(moved);
    } catch (cause) {
      setFailure({ chartId, detail: moveFailureDetail(cause, to.location) });
    } finally {
      setRunning(chartId, false);
    }
  }

  return { marks, busy, failure, last, move };
}
