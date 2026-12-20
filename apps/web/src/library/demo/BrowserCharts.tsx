/**
 * The In this browser area of a signed-in demo library: the charts made here before signing in,
 * each with Move to my account, and the outcome of the last copy.
 */
import type { ChartMeta } from '@openstudio/library/types';
import { Button, Notice } from '../../ui';
import { MovedNotice } from './MovedNotice';
import type { LibrarySide } from './move-chart';
import type { MovedMarks } from './moved-marks';
import { type BrowserLibrary, useBrowserLibrary } from './useBrowserLibrary';
import { type MoveDestination, useMoveToAccount } from './useMoveToAccount';

const HEADING_ID = 'browser-charts-heading';

/** Lists this browser's charts with Move to my account for the signed-in member. */
export function BrowserCharts({ destination }: { destination: MoveDestination }) {
  const { library, reload } = useBrowserLibrary();
  const moves = useMoveToAccount(destination);
  const titleOf = (id: string) =>
    library.status === 'ready' ? library.charts.find((chart) => chart.id === id)?.title : undefined;
  return (
    <section aria-labelledby={HEADING_ID} className="flex flex-col gap-2 border-t border-line pt-4">
      <h2 id={HEADING_ID} className="type-heading text-ink">
        In this browser
      </h2>
      <p className="type-caption max-w-measure text-muted">
        Charts you made before signing in are still saved in this browser. Move to my account copies
        a chart into your account with its theme and uploaded fonts. The chart in this browser stays
        where it is.
      </p>
      {moves.last && <MovedNotice moved={moves.last} />}
      {moves.failure && library.status === 'ready' && (
        <Notice
          tone="danger"
          title={`Could not move “${titleOf(moves.failure.chartId) || 'Untitled chart'}”`}
          actions={
            <Button onPress={() => void moves.move(library.side, moves.failure?.chartId ?? '')}>
              Try again
            </Button>
          }
        >
          {moves.failure.detail}
        </Notice>
      )}
      <BrowserChartList
        library={library}
        reload={reload}
        marks={moves.marks}
        busy={moves.busy}
        onMove={(side, id) => void moves.move(side, id)}
      />
    </section>
  );
}

interface ListProps {
  library: BrowserLibrary;
  reload: () => void;
  marks: MovedMarks;
  busy: ReadonlySet<string>;
  onMove: (side: LibrarySide, id: string) => void;
}

function BrowserChartList({ library, reload, marks, busy, onMove }: ListProps) {
  if (library.status === 'loading')
    return <p className="type-caption text-muted">Reading the charts in this browser.</p>;
  if (library.status === 'unavailable')
    return <Notice tone="warning" isLive={false} title={library.reason} />;
  if (library.status === 'failed')
    return (
      <Notice
        tone="danger"
        title="Could not read the charts in this browser"
        actions={<Button onPress={reload}>Try again</Button>}
      >
        Your charts are still saved here. Try again, or reload the page.
      </Notice>
    );
  if (!library.charts.length)
    return <p className="type-caption text-muted">No charts are saved in this browser.</p>;
  return (
    <ul aria-label="Charts in this browser" className="flex flex-col">
      {library.charts.map((chart) => (
        <li
          key={chart.id}
          aria-label={chart.title || 'Untitled chart'}
          className="flex min-h-control items-center justify-between gap-4 border-b border-line py-1"
        >
          <span className="type-body-strong min-w-0 truncate text-ink">
            {chart.title || 'Untitled chart'}
          </span>
          <RowState
            chart={chart}
            moved={marks[chart.id] === chart.revision}
            isBusy={busy.has(chart.id)}
            onMove={() => onMove(library.side, chart.id)}
          />
        </li>
      ))}
    </ul>
  );
}

interface RowStateProps {
  chart: ChartMeta;
  moved: boolean;
  isBusy: boolean;
  onMove: () => void;
}

function RowState({ chart, moved, isBusy, onMove }: RowStateProps) {
  if (chart.status !== 'ok')
    return (
      <span className="type-caption text-muted">
        {chart.statusReason ?? 'This chart cannot be opened here.'}
      </span>
    );
  if (moved) return <span className="type-caption text-muted">Moved</span>;
  return (
    <Button isDisabled={isBusy} onPress={onMove}>
      Move to my account
    </Button>
  );
}
