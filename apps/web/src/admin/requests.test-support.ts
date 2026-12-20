/**
 * Pending access requests for the Requests tab's tests. Visitors file requests through the
 * server-rendered form at `/request-access`, which the browser tests can't reach (only `/_studio`
 * and `/sign-in` are proxied to the test server). So the requests are added at the HTTP boundary:
 * every list and decision still goes to the real demo server first, keeping its session, CSRF and
 * admin checks, and only the answers about the seeded requests are filled in here.
 */
import type { AccessRequest } from '../accounts/api';
import { network } from '../test/network/browser';
import { forwardToServer, localRoute, STUDIO_V1 } from '../test/network/studio-server';

const LIST_PATH = `${STUDIO_V1}/admin/access-requests`;
const DECISION_PATH = /^\/_studio\/v1\/admin\/access-requests\/([a-f0-9]{32})\/(approve|decline)$/;

/** Bea's and Cal's requests as the server lists them, oldest first. */
export const BEA: AccessRequest = {
  id: 'b'.repeat(32),
  name: 'Bea Hall',
  email: 'bea@example.org',
  organization: 'City Desk',
  note: 'Local election results',
  createdAt: Date.UTC(2026, 11, 18, 9),
  status: 'pending',
};
export const CAL: AccessRequest = {
  id: 'c'.repeat(32),
  name: 'Cal Ortiz',
  email: 'cal@example.org',
  organization: 'Harbor News',
  note: 'Port traffic by month',
  createdAt: Date.UTC(2026, 11, 19, 14),
  status: 'pending',
};

/** A decision the server recorded for a seeded request. */
export interface RecordedDecision {
  id: string;
  decision: 'approve' | 'decline';
}

/**
 * Lists `requests` as pending on the real server's list and records the decisions it accepts.
 * @returns The decisions in the order the server took them, and a way to make a request vanish as
 *   another admin's decision would, after which the real server answers it as not found.
 */
export function seedAccessRequests(requests: AccessRequest[]) {
  const pending = new Map(requests.map((request) => [request.id, request]));
  const decisions: RecordedDecision[] = [];
  network.use(
    localRoute(
      'GET',
      (path) => path === LIST_PATH,
      async ({ request }) => {
        const answer = await forwardToServer(request);
        if (answer.status !== 200) return answer;
        const body = (await answer.json()) as { requests: AccessRequest[] };
        return Response.json({ requests: [...body.requests, ...pending.values()] });
      },
    ),
    localRoute(
      'POST',
      (path) => DECISION_PATH.test(path),
      async ({ request }) => {
        const answer = await forwardToServer(request);
        const [, id = '', decision] = new URL(request.url).pathname.match(DECISION_PATH) ?? [];
        // The real server checked the session and admin role; it only lacks the seeded row.
        if (answer.status !== 404 || !pending.delete(id)) return answer;
        if (decision !== 'approve' && decision !== 'decline') return answer;
        decisions.push({ id, decision });
        return Response.json({ id, status: decision === 'approve' ? 'approved' : 'declined' });
      },
    ),
  );
  return {
    decisions: () => [...decisions],
    decidedElsewhere: (id: string) => pending.delete(id),
  };
}
