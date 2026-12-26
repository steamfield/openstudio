/**
 * Invite acceptance and password reset pages with single-use, recoverable link consumption. While
 * passwords are off, an invite leads to organization sign-in and a reset link is refused.
 */
import type { Context } from 'hono';
import type { AccountsDeps } from '../accounts/deps';
import { AccountInputError, checkName, checkPassword } from '../accounts/input';
import {
  consumeLink,
  type Link,
  LinkUnusableError,
  readLink,
  releaseLink,
} from '../accounts/links';
import { organizationOnly, PASSWORDS_OFF } from '../accounts/oidc/settings';
import { revokeAccess } from '../accounts/revoke';
import { workspaceName } from '../accounts/setup';
import type { Role } from '../accounts/types';
import {
  createMember,
  EmailTakenError,
  findMember,
  MemberNotFoundError,
  setPassword,
} from '../accounts/users';
import { recordRequest } from '../audit';
import { inTransaction } from '../db/sqlite';
import {
  type Fields,
  organizationForm,
  passwordSignIn,
  passwordsOffPage,
  signInPage,
} from './credentials';
import { document, escapeHtml, type FormState, field, formMessage } from './document';

/** The validated identity carried by a live invite or reset link. */
interface LinkIdentity {
  email: string;
  role: Role;
  userId: string;
  inviter: string;
}

/** Reads a link's current identity without reserving or consuming it.
 * @throws Database errors when the link or member cannot be read.
 */
function identity(deps: AccountsDeps, kind: Link['kind'], code: string): LinkIdentity | null {
  const link = readLink(deps.db, kind, code, deps.clock.now());
  if (!link) return null;
  if (kind === 'invite') {
    if (!link.email || (link.role !== 'admin' && link.role !== 'member')) return null;
    const inviter = link.createdBy ? findMember(deps.db, link.createdBy)?.name : null;
    return { email: link.email, role: link.role, userId: '', inviter: inviter ?? 'An admin' };
  }
  const member = link.userId ? findMember(deps.db, link.userId) : null;
  return member ? { email: member.email, role: member.role, userId: member.id, inviter: '' } : null;
}

/** Shows an expired, used or unknown invite or reset link.
 * @throws Database errors when the workspace cannot be read.
 */
function unusablePage(
  c: Context,
  deps: AccountsDeps,
  kind: Link['kind'],
  state: FormState = {},
): Response {
  const { issue, status = 410 } = state;
  const lifetime =
    kind === 'invite'
      ? 'Invite links work once, for 7 days.'
      : 'Reset links work once, for 1 hour.';
  return document(c, `This ${kind} link can't be used`, {
    content: `${formMessage(issue)}<p class="lede">It was already used, or it expired. ${lifetime}</p><div class="notice"><p class="notice-title">Ask an admin for a new link</p><p>Admins of ${escapeHtml(workspaceName(deps.db) ?? 'OpenStudio')} can create one under Admin, Members.</p></div><p>Already have an account? <a href="/sign-in">Sign in</a></p>`,
    status,
  });
}

/** Shows a live link's form or the corresponding unusable page, without consuming it. A reset link
 * shows the sign-in page while passwords are off.
 * @throws Database errors when the link, workspace or members cannot be read.
 */
export function linkPage(
  c: Context,
  deps: AccountsDeps,
  target: { kind: Link['kind']; code: string },
  state: FormState = {},
): Response {
  const { kind, code } = target;
  if (kind === 'reset' && organizationOnly(deps))
    return state.issue ? signInPage(c, deps, state) : passwordsOffPage(c, deps);
  const current = identity(deps, kind, code);
  if (!current)
    return unusablePage(c, deps, kind, { ...state, status: state.status === 429 ? 429 : 410 });
  return livePage(c, deps, { kind, code, current }, state);
}

/** Renders a validated link's form with its fixed email and role.
 * @throws Database errors when the workspace cannot be read.
 */
function livePage(
  c: Context,
  deps: AccountsDeps,
  target: { kind: Link['kind']; code: string; current: LinkIdentity },
  state: FormState,
): Response {
  const { kind, code, current } = target;
  if (kind === 'invite' && organizationOnly(deps))
    return organizationInvitePage(c, deps, current, state);
  const { values = {}, issue, status = 200 } = state;
  const workspace = workspaceName(deps.db) ?? 'OpenStudio';
  const email = escapeHtml(current.email);
  const title = kind === 'invite' ? `Join ${workspace}` : 'Choose a new password';
  const introduction =
    kind === 'invite'
      ? invitation(deps, current)
      : `<p class="lede">For ${email} on ${escapeHtml(workspace)}. You were signed out everywhere when this link was made.</p>`;
  const name =
    kind === 'invite'
      ? field(
          'name',
          'Your name',
          { type: 'text', autocomplete: 'name', value: values.name },
          issue,
        )
      : '';
  const hint =
    kind === 'invite'
      ? `At least 12 characters. You sign in with ${email} and this password.`
      : 'At least 12 characters.';
  return document(c, title, {
    content: `${introduction}${formMessage(issue)}<form method="post" action="/${kind}/${escapeHtml(code)}">${name}${field('password', kind === 'reset' ? 'New password' : 'Password', { type: 'password', autocomplete: 'new-password', help: hint }, issue)}<div class="actions"><button type="submit">${kind === 'invite' ? 'Create account' : 'Save password and sign in'}</button></div></form>`,
    status,
  });
}

/** Says who invited whom, and as what. */
function invitation(deps: AccountsDeps, { inviter, email, role }: LinkIdentity): string {
  return `<p class="lede">${escapeHtml(inviter)} invited <span class="identity">${escapeHtml(email)}</span> to OpenStudio on ${escapeHtml(deps.site.host)}, as ${role === 'admin' ? 'an admin' : 'a member'}.</p>`;
}

/** Shows a live invite as the way in through the organization, which creates the member.
 * @throws Database errors when the workspace cannot be read.
 */
function organizationInvitePage(
  c: Context,
  deps: AccountsDeps,
  current: LinkIdentity,
  { issue, status = 200 }: FormState,
): Response {
  return document(c, `Join ${workspaceName(deps.db) ?? 'OpenStudio'}`, {
    content: `${invitation(deps, current)}${formMessage(issue)}<p>Sign in as ${escapeHtml(current.email)} and your account is created.</p>${organizationForm('')}`,
    status,
  });
}

/** Validates before consuming, then creates the invited member or changes the reset password.
 * While passwords are off it refuses both and leaves the link as it was.
 * @throws Authentication, hashing and database errors; failed account writes release the link.
 */
export async function postLink(
  c: Context,
  deps: AccountsDeps,
  target: { kind: Link['kind']; code: string },
  values: Fields,
): Promise<Response> {
  const { kind, code } = target;
  if (kind === 'reset' && organizationOnly(deps)) return passwordsOffPage(c, deps);
  const current = identity(deps, kind, code);
  if (!current) return unusablePage(c, deps, kind);
  if (organizationOnly(deps))
    return organizationInvitePage(c, deps, current, {
      issue: { message: PASSWORDS_OFF },
      status: 403,
    });
  try {
    if (kind === 'invite') checkName(values.name ?? '');
    checkPassword(values.password ?? '');
  } catch (error) {
    if (!(error instanceof AccountInputError)) throw error;
    return livePage(c, deps, { kind, code, current }, { values, issue: error, status: 400 });
  }
  let consumed: Link;
  try {
    consumed = consumeLink(deps.db, kind, code, deps.clock.now());
  } catch (error) {
    if (error instanceof LinkUnusableError) return unusablePage(c, deps, kind);
    throw error;
  }
  return finishLink(c, deps, { kind, code, current, consumed }, values);
}

/** Recovers a consumed link on a failed account write and propagates unexpected failures.
 * @throws Authentication, hashing and database errors that prevent the write, revocation or sign-in.
 */
async function finishLink(
  c: Context,
  deps: AccountsDeps,
  target: { kind: Link['kind']; code: string; current: LinkIdentity; consumed: Link },
  values: Fields,
): Promise<Response> {
  const { kind, code, current, consumed } = target;
  try {
    if (kind === 'invite') {
      const actor = await createMember(deps.auth, {
        name: values.name ?? '',
        email: current.email,
        role: current.role,
        password: values.password ?? '',
      });
      recordRequest(deps, c, { action: 'member_joined', actor, detail: { how: 'link' } });
    } else {
      await setPassword(
        {
          db: deps.db,
          auth: deps.auth,
          accessChanged: deps.sessions.accessChanged,
          now: deps.clock.now,
        },
        current.userId,
        values.password ?? '',
      );
      recordRequest(deps, c, {
        action: 'password_changed',
        actor: { id: current.userId, email: current.email },
      });
    }
  } catch (error) {
    releaseLink(deps.db, consumed.id);
    if (
      error instanceof AccountInputError ||
      error instanceof EmailTakenError ||
      error instanceof MemberNotFoundError
    ) {
      return livePage(c, deps, { kind, code, current }, { values, issue: error, status: 400 });
    }
    throw error;
  }
  if (kind === 'reset') {
    inTransaction(deps.db, () => revokeAccess(deps.db, current.userId));
    deps.sessions.accessChanged(current.userId);
  }
  return passwordSignIn(c, deps, { email: current.email, password: values.password ?? '' });
}
