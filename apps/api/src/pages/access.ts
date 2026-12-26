/**
 * The demo's request-access form and each requester's private request page. Both send no
 * referrer, so a request token in the address never leaves in a Referer header.
 */
import type { Context } from 'hono';
import { AccessRequestInputError, checkAccessRequest } from '../access-requests/input';
import { issueRequestInvite, stageOf } from '../access-requests/invite';
import type { RequestStage } from '../access-requests/stage';
import {
  addRequest,
  deleteExpiredRequests,
  RequestsFullError,
  requestByToken,
} from '../access-requests/store';
import type { AccountsDeps } from '../accounts/deps';
import { recordRequest } from '../audit';
import type { Fields } from './credentials';
import { document, escapeHtml, type FormState, field, formMessage } from './document';

/** The browser storage key the editor reads to lead a requester back to their page. */
export const REQUEST_STORAGE_KEY = 'openstudio:access-request';

/** Shows the request form, keeping typed values after a refusal. */
export function requestFormPage(c: Context, state: FormState = {}): Response {
  const { values = {}, issue, status = 200 } = state;
  const text = (name: string, label: string, autocomplete: string, type = 'text') =>
    field(name, label, { type, autocomplete, value: values[name] }, issue);
  return withoutReferrer(
    document(c, 'Request access', {
      content: `<p class="lede">Publishing on this demo needs an account. An admin reads each request. No email is sent: the next page has a private link that shows the answer.</p>${formMessage(issue)}<form method="post" action="/request-access">${text('name', 'Your name', 'name')}${text('email', 'Email', 'email', 'email')}${text('organization', 'Organization', 'organization')}${text('note', 'What do you want to publish?', 'off')}<div class="field" hidden><label for="website">Website</label><input id="website" name="website" type="text" autocomplete="off" tabindex="-1"></div><div class="actions"><button type="submit">Send request</button></div></form>`,
      status,
    }),
  );
}

/**
 * Stores a checked request and opens its private page, or shows the form with the refusal.
 * @throws Storage errors and errors from the injected clock.
 */
export function postRequest(c: Context, deps: AccountsDeps, values: Fields): Response {
  // People never see the hidden website field; only form-filling programs answer it.
  if (values.website)
    return requestFormPage(c, {
      values,
      issue: { message: 'This request could not be sent.' },
      status: 400,
    });
  try {
    const input = checkAccessRequest(values);
    deleteExpiredRequests(deps.db, deps.clock.now());
    const token = addRequest(deps.db, input, deps.clock);
    c.header('Referrer-Policy', 'no-referrer');
    return c.redirect(`/request/${token}`, 303);
  } catch (error) {
    if (error instanceof AccessRequestInputError)
      return requestFormPage(c, { values, issue: error, status: 400 });
    if (error instanceof RequestsFullError)
      return requestFormPage(c, { values, issue: { message: error.message }, status: 503 });
    throw error;
  }
}

/**
 * Shows where a request stands, and remembers its private path in this browser.
 * @throws Storage errors.
 */
export function requestPage(
  c: Context,
  deps: AccountsDeps,
  token: string,
  state: FormState = {},
): Response {
  deleteExpiredRequests(deps.db, deps.clock.now());
  const request = requestByToken(deps.db, token);
  if (!request) return unknownRequestPage(c, state);
  return stagePage(c, { token, stage: stageOf(deps.db, request, deps.clock.now()) }, state);
}

/**
 * Creates an invite for an approved request and opens it, or shows why it can't.
 * @throws Storage errors and errors from the injected clock.
 */
export function postRequestInvite(c: Context, deps: AccountsDeps, token: string): Response {
  deleteExpiredRequests(deps.db, deps.clock.now());
  const outcome = issueRequestInvite(deps.db, token, deps.clock);
  if (outcome.kind === 'unknown') return unknownRequestPage(c);
  if (outcome.kind === 'refused')
    return stagePage(c, { token, stage: outcome.stage }, { status: 409 });
  recordRequest(deps, c, {
    action: 'invite_created',
    target: outcome.invite.email ?? undefined,
    detail: { role: outcome.invite.role },
  });
  c.header('Referrer-Policy', 'no-referrer');
  return c.redirect(`/invite/${outcome.code}`, 303);
}

/** What each stage's page says; `action` adds the Create your account button. */
const STAGE_COPY: Record<RequestStage, { title: string; lede: string; action?: true }> = {
  pending: {
    title: 'Pending',
    lede: 'An admin hasn&#39;t decided yet. Keep this page&#39;s link: it is the only way back to your request, and this browser remembers it.',
  },
  declined: {
    title: 'Declined',
    lede: 'An admin declined this request. You can still run OpenStudio yourself.',
  },
  approved: {
    title: 'Approved',
    lede: 'Create your account. The invite works once, for 7 days.',
    action: true,
  },
  'invite-open': {
    title: 'Approved',
    lede: 'Your invite is open. Use the invite page you opened; after the invite expires you can create a new one here.',
  },
  'invite-used': {
    title: 'Approved',
    lede: 'Your account has been created. <a href="/sign-in">Sign in</a>',
  },
  'invite-withdrawn': {
    title: 'Invite withdrawn',
    lede: 'This invite is no longer available. <a href="/request-access">Send a new request</a> if you still need access.',
  },
};

/** Renders one stage of a known request. */
function stagePage(
  c: Context,
  target: { token: string; stage: RequestStage },
  state: FormState,
): Response {
  const { title, lede, action } = STAGE_COPY[target.stage];
  const path = `/request/${target.token}`;
  const button = action
    ? `<form method="post" action="${escapeHtml(path)}"><div class="actions"><button type="submit">Create your account</button></div></form>`
    : '';
  // The path is a validated token, so JSON quoting keeps it a plain string in the script.
  const remember = `<script>try{localStorage.setItem(${JSON.stringify(REQUEST_STORAGE_KEY)},${JSON.stringify(path)})}catch{}</script>`;
  return withoutReferrer(
    document(c, title, {
      content: `${formMessage(state.issue)}<p class="lede">${lede}</p>${button}${remember}`,
      status: state.status ?? 200,
    }),
  );
}

/** Shows a malformed, unknown or deleted request link. */
function unknownRequestPage(c: Context, state: FormState = {}): Response {
  return withoutReferrer(
    document(c, 'Request not found', {
      content: `${formMessage(state.issue)}<p class="lede">This request link is unknown, or the request was deleted 30 days after submission or a decision.</p><p><a href="/request-access">Request access</a></p>`,
      status: state.status === 429 ? 429 : 404,
    }),
  );
}

/** Replaces the account pages' same-origin referrer policy with none. */
function withoutReferrer(response: Response): Response {
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}
