/**
 * The "Last agent edit" dialog: on each open it asks the server which agent batch last changed
 * the chart and shows that batch's revision, its self-reported client and its changes in order.
 * It only reads. Nothing here touches the document, its history or the assistant.
 */

import { createServedRequest, type StoreToken } from '@openstudio/library/served-request';
import { type JSX, useEffect, useState } from 'react';
import { Button, Dialog, DialogPresence, Loading, Notice, useLoadingTransition } from '../ui';
import {
  type LastAgentEdit as Edit,
  lastAgentEditFailure,
  lastAgentEditPath,
  readLastAgentEdit,
  UNREADABLE_EDIT,
} from './last-agent-edit';

const TITLE = 'Last agent edit';
const NO_EDIT = 'No recent edit available';

type Reading =
  | { status: 'reading' }
  | { status: 'read'; edit: Edit | null }
  | { status: 'failed'; message: string };

/**
 * Reads chart `id`'s last agent edit once, through the store's authenticated request path.
 * Cleanup aborts the request and drops its answer, so a closed or replaced reader never shows it.
 */
function useLastAgentEdit(id: string, token: StoreToken): Reading {
  const [reading, setReading] = useState<Reading>({ status: 'reading' });
  useEffect(() => {
    const controller = new AbortController();
    const served = createServedRequest(globalThis.location.origin, {
      fetch: (input, init) => globalThis.fetch(input, init),
      token,
    });
    const settle = (next: Reading) => {
      if (!controller.signal.aborted) setReading(next);
    };
    void (async () => {
      try {
        const response = await served.request(lastAgentEditPath(id), {
          signal: controller.signal,
        });
        const answer = readLastAgentEdit(await served.readJson<unknown>(response));
        settle(
          answer.ok
            ? { status: 'read', edit: answer.edit }
            : { status: 'failed', message: UNREADABLE_EDIT },
        );
      } catch (cause) {
        if (controller.signal.aborted) return;
        console.error('Reading the last agent edit failed.', cause);
        settle({ status: 'failed', message: lastAgentEditFailure(cause) });
      }
    })();
    return () => controller.abort();
  }, [id, token]);
  return reading;
}

/** Keys each change by its text and how often that text came before, since a batch may repeat one. */
function keyedChanges(changes: string[]): { key: string; change: string }[] {
  const seen = new Map<string, number>();
  return changes.map((change) => {
    const occurrence = seen.get(change) ?? 0;
    seen.set(change, occurrence + 1);
    return { key: `${occurrence}:${change}`, change };
  });
}

function EditDetail({ edit }: { edit: Edit }): JSX.Element {
  return (
    <>
      <dl className="border-b border-line">
        <div className="grid grid-cols-[--spacing(32)_minmax(0,1fr)] gap-3 border-t border-line py-2">
          <dt className="type-caption text-muted">Saved as revision</dt>
          <dd>{edit.revision}</dd>
        </div>
        <div className="grid grid-cols-[--spacing(32)_minmax(0,1fr)] gap-3 border-t border-line py-2">
          <dt className="type-caption text-muted">Client, as it reported itself</dt>
          <dd>{edit.client}</dd>
        </div>
      </dl>
      <ol aria-label="Changes in this edit" className="list-decimal pl-5">
        {keyedChanges(edit.changes).map(({ key, change }) => (
          <li key={key}>{change}</li>
        ))}
      </ol>
    </>
  );
}

function ReadingBody({ reading }: { reading: Reading }): JSX.Element {
  const loading = useLoadingTransition(reading.status === 'reading');
  if (reading.status === 'reading' || loading.visible)
    return <Loading transition={loading.props} layout="text" label="Reading the last agent edit" />;
  if (reading.status === 'failed') return <Notice tone="danger" title={reading.message} />;
  if (reading.edit === null) return <p>{NO_EDIT}</p>;
  return <EditDetail edit={reading.edit} />;
}

function LastAgentEditReader(props: {
  chartId: string;
  token: StoreToken;
  onClose(): void;
}): JSX.Element {
  const reading = useLastAgentEdit(props.chartId, props.token);
  return (
    <Dialog
      title={TITLE}
      isOpen
      onOpenChange={(isOpen) => {
        if (!isOpen) props.onClose();
      }}
      actions={<Button onPress={props.onClose}>Close</Button>}
    >
      <p>The latest batch an agent saved to this chart while OpenStudio has been running.</p>
      <ReadingBody reading={reading} />
    </Dialog>
  );
}

/**
 * Dialog "Last agent edit" for chart `chartId`, mounted only while open so every open reads
 * afresh and nothing from an earlier open is left on screen. The editor remounts for each chart,
 * so an open dialog never outlives the chart it read.
 */
export function LastAgentEdit(props: {
  chartId: string;
  token: StoreToken;
  isOpen: boolean;
  onClose(): void;
}): JSX.Element | null {
  return (
    <DialogPresence>
      {props.isOpen && (
        <LastAgentEditReader chartId={props.chartId} token={props.token} onClose={props.onClose} />
      )}
    </DialogPresence>
  );
}
