/** The last step before a pasted or uploaded OpenData chart becomes a separate project. */
import type { ChartSnapshot } from '@openstudio/core/opendata/chart-result';
import { useEffect, useState } from 'react';
import { Button, DataTable, Dialog, DialogPresence } from '../ui';

const SAMPLE_ROWS = 8;

interface Decision {
  snapshot: ChartSnapshot;
  resolve(approved: boolean): void;
}

/** Ask once per candidate. Leaving the screen cancels the pending import. */
export function useSnapshotReview() {
  const [decision, setDecision] = useState<Decision | null>(null);
  useEffect(() => () => decision?.resolve(false), [decision]);

  function review(snapshot: ChartSnapshot) {
    return new Promise<boolean>((resolve) => setDecision({ snapshot, resolve }));
  }

  function finish(approved: boolean) {
    decision?.resolve(approved);
    setDecision(null);
  }

  const dialog = (
    <DialogPresence>
      {decision && (
        <Dialog
          title="Review OpenData chart"
          wide
          isOpen
          onOpenChange={(open) => {
            if (!open) finish(false);
          }}
          actions={
            <>
              <Button onPress={() => finish(false)}>Cancel</Button>
              <Button variant="primary" onPress={() => finish(true)}>
                Create snapshot
              </Button>
            </>
          }
        >
          <SnapshotDetails snapshot={decision.snapshot} />
        </Dialog>
      )}
    </DialogPresence>
  );
  return { review, dialog };
}

function SnapshotDetails({ snapshot }: { snapshot: ChartSnapshot }) {
  const { project, datasets, filters, limit, completeness } = snapshot;
  const { title, source } = project.spec.chrome ?? {};
  const rows = project.source.slice(0, SAMPLE_ROWS);
  const fields = [...new Set(rows.flatMap(Object.keys))];
  const count = project.source.length;
  const credit = typeof source === 'string' ? source : source?.text;
  return (
    <div className="grid min-w-0 gap-3 wrap-anywhere">
      <h3 className="type-heading text-ink">
        {(typeof title === 'string' ? title : title?.text) || 'Untitled chart'}
      </h3>
      <div className="grid gap-1">
        <p>Dataset: {datasets.join(', ') || 'Not supplied'}</p>
        {filters.length > 0 && <p>Query filters: {filters.join(' · ')}</p>}
        {limit !== undefined && (
          <p>
            Query limit: {limit.toLocaleString('en-US')} {limit === 1 ? 'row' : 'rows'}
          </p>
        )}
        <p>
          {count > SAMPLE_ROWS && `First ${SAMPLE_ROWS} of `}
          {count.toLocaleString('en-US')} {count === 1 ? 'row' : 'rows'} ·{' '}
          {completeness === 'complete' ? 'Reported as complete' : 'Completeness unknown'}
        </p>
      </div>
      <DataTable
        aria-label="Sample rows"
        columns={fields.map((field, index) => ({
          id: String(index),
          label: field,
          numeric: typeof rows.find((row) => row[field] != null)?.[field] === 'number',
        }))}
        rows={rows}
        rowId={(_, index) => `row-${index}`}
        cell={(row, column) => {
          const field = fields[Number(column.id)];
          return Object.hasOwn(row, field) ? String(row[field] ?? '') : '';
        }}
      />
      <div>
        <p>Reader credit: {credit || 'None'}</p>
        {typeof source === 'object' && source?.href && (
          <p className="type-caption text-muted">{source.href}</p>
        )}
      </div>
      <p>
        This creates a separate, editable chart. Studio saves the data and design without saving or
        running the query.
      </p>
    </div>
  );
}
