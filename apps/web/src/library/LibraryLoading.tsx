/** The first chart list read has no results yet. Refreshes keep the existing rows. */
import { LoadingPlaceholder, Skeleton, Working } from '../ui';
import { LIVE_TRACKS, TRASH_TRACKS } from './ChartRow';
import type { LibraryPlace } from './query';
import { readView } from './view-preferences';

const widths = ['w-3/5', 'w-4/5', 'w-1/2', 'w-2/3'];

/** Match the thumbnail grid or the list, including the wider action column in Trash. */
export function LibraryLoading({ place }: { place: LibraryPlace }) {
  const { grid } = readView(place);
  return (
    <div className="min-w-0 overflow-hidden">
      <div className="flex h-9 items-center">
        <Working label="Loading charts and projects" />
      </div>
      <div aria-hidden="true" className="mt-4 flex h-11 items-start gap-3 border-b border-line">
        <Skeleton className="h-control w-80 max-w-1/2" />
        <Skeleton className="ml-auto h-control w-32" />
        <Skeleton className="h-control w-20" />
      </div>
      {grid ? (
        <div className="mt-6">
          <LoadingPlaceholder layout="tiles" />
        </div>
      ) : (
        <div className="mt-3">
          {widths.map((width) => (
            <div
              key={width}
              className={`grid h-14 items-center gap-3 border-b border-line ${place === 'trash' ? TRASH_TRACKS : LIVE_TRACKS}`}
            >
              <div />
              <Skeleton className="h-10 w-16" />
              <div className="grid gap-1.5">
                <Skeleton className={`h-3 ${width}`} />
                <Skeleton className="h-2 w-1/3" />
              </div>
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
              {place !== 'trash' && <Skeleton className="h-3 w-3/4" />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
