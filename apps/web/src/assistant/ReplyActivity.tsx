/** Keeps the elapsed clock out of the live region while work continues without text. */
import { useEffect, useState } from 'react';
import { Working } from '../ui';
import type { Activity } from './reply-activity';

function Elapsed({ startedAt }: { startedAt: number }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const tick = () => setSeconds(Math.floor((Date.now() - startedAt) / 1000));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [startedAt]);
  if (seconds < 5) return null;
  return (
    <span aria-hidden="true">
      {seconds < 60
        ? `${seconds}s`
        : `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`}
    </span>
  );
}

/** Shows the current action with round and time when a reply takes longer. */
export function ReplyActivity({ label, activity }: { label: string; activity?: Activity }) {
  return (
    <div className="type-caption flex flex-wrap items-center gap-x-2 gap-y-1 text-muted">
      <div className="min-w-0 flex-1 wrap-anywhere">
        <Working label={activity?.tool ?? label} />
      </div>
      {activity && activity.round > 1 && <span>Round {activity.round}</span>}
      {activity && <Elapsed startedAt={activity.startedAt} />}
    </div>
  );
}
