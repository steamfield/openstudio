/** The known shape of public-data results while the live Working status announces the wait. */

import { classes, Skeleton } from '../ui';

/** Five result rows and the detail beside them, without stale or accessible content. */
export function FindDataPlaceholder() {
  return (
    <div className="flex min-h-80 flex-1 flex-col overflow-hidden max-lg:divide-y max-lg:divide-line-strong lg:flex-row border-t border-line-strong">
      <div aria-hidden="true" className="max-lg:max-h-80 lg:w-3/5 overflow-hidden">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="grid gap-2 border-b border-line px-4 py-3">
            <Skeleton className={classes('h-4', index % 2 === 0 ? 'w-3/5' : 'w-4/5')} />
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className={classes('h-4', index % 2 === 0 ? 'w-4/5' : 'w-2/3')} />
          </div>
        ))}
      </div>
      <div
        aria-hidden="true"
        className="flex lg:w-2/5 flex-col gap-4 overflow-hidden lg:border-l border-line-strong px-6 py-5"
      >
        <Skeleton className="h-6 w-4/5" />
        <Skeleton className="h-4 w-2/3" />
        <div className="grid gap-2 border-y border-line py-3">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-3/5" />
          <Skeleton className="h-4 w-1/2" />
        </div>
        <div className="grid gap-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      </div>
    </div>
  );
}
