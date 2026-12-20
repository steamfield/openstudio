/** The demo's Requests panel: pending access requests with Approve, Decline and Decline all. */
import { useState } from 'react';
import type { AccessRequest, AccountsApi } from '../accounts/api';
import { Button, Dialog, Loading, Notice, useLoadingTransition } from '../ui';
import { useAccessRequests } from './use-access-requests';

const NO_MAIL =
  'Approving lets the requester create a member account from their private request page. No email is sent.';

/** Lists pending requests and records each decision on the server. */
export function AccessRequests({ api }: { api: AccountsApi }) {
  const { list, busy, outcome, reload, decide } = useAccessRequests(api);
  const [confirmingAll, setConfirmingAll] = useState(false);
  const loading = useLoadingTransition(list.status === 'loading');
  if (list.status === 'loading' || loading.visible)
    return <Loading layout="table" transition={loading.props} label="Loading requests" />;
  if (list.status === 'failed')
    return (
      <Notice
        tone="danger"
        title="Could not load the requests."
        actions={<Button onPress={reload}>Try again</Button>}
      >
        {list.message}
      </Notice>
    );
  const { requests } = list;
  return (
    <section className="grid gap-4" aria-label="Access requests">
      <div className="flex items-center justify-between gap-4">
        <p className="type-body text-muted">{NO_MAIL}</p>
        {requests.length > 1 && (
          <Button isDisabled={busy.size > 0} onPress={() => setConfirmingAll(true)}>
            Decline all
          </Button>
        )}
      </div>
      {outcome?.tone === 'failed' && <Notice tone="danger" title={outcome.message} />}
      {outcome?.tone === 'done' && (
        <output className="type-body text-ink-2">{outcome.message}</output>
      )}
      {requests.length ? (
        <RequestsTable
          requests={requests}
          busy={busy}
          onApprove={(request) => void decide([request], 'approve')}
          onDecline={(request) => void decide([request], 'decline')}
        />
      ) : (
        <p className="type-body text-muted">No pending requests.</p>
      )}
      <Dialog
        isOpen={confirmingAll}
        title={`Decline all ${requests.length} requests?`}
        onOpenChange={setConfirmingAll}
        actions={
          <>
            <Button autoFocus onPress={() => setConfirmingAll(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onPress={() => {
                setConfirmingAll(false);
                void decide(requests, 'decline');
              }}
            >
              Decline all
            </Button>
          </>
        }
      >
        <p>Each requester's private page will say the request was declined. No email is sent.</p>
      </Dialog>
    </section>
  );
}

/** One row per request, with the requester, their note and the two decisions. */
function RequestsTable({
  requests,
  busy,
  onApprove,
  onDecline,
}: {
  requests: AccessRequest[];
  busy: ReadonlySet<string>;
  onApprove: (request: AccessRequest) => void;
  onDecline: (request: AccessRequest) => void;
}) {
  return (
    <table aria-label="Pending requests" className="type-body w-full table-fixed text-left">
      <thead className="type-body-strong border-b border-line-strong">
        <tr>
          <th scope="col" className="w-1/3 py-2 pr-4">
            Requester
          </th>
          <th scope="col" className="py-2 pr-4">
            What they want to publish
          </th>
          <th scope="col" className="w-52">
            <span className="sr-only">Decision</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {requests.map((request) => (
          <tr key={request.id} className="border-b border-line align-top">
            <td className="py-3 pr-4">
              <span className="type-body-strong block truncate">{request.name}</span>
              <span className="block truncate">{request.email}</span>
              <span className="type-caption block truncate text-muted">{request.organization}</span>
            </td>
            <td className="py-3 pr-4 wrap-anywhere">{request.note}</td>
            <td className="py-3 text-right">
              <div className="flex justify-end gap-2">
                <Button
                  variant="primary"
                  aria-label={`Approve ${request.name}`}
                  isDisabled={busy.has(request.id)}
                  onPress={() => onApprove(request)}
                >
                  Approve
                </Button>
                <Button
                  aria-label={`Decline ${request.name}`}
                  isDisabled={busy.has(request.id)}
                  onPress={() => onDecline(request)}
                >
                  Decline
                </Button>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
