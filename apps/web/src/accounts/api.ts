/** Sends accounts requests through the served store's shared credential lifecycle. */
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { StoreUnavailableError } from '@openstudio/library/errors';
import { createServedRequest, type StoreToken } from '@openstudio/library/served-request';

/** A member's workspace permissions. */
export type Role = 'admin' | 'member';

/** The signed-in member and workspace shown in account controls. */
export interface AccountProfile {
  id: string;
  name: string;
  email: string;
  role: Role;
  workspace: string | null;
}

/** An agent token's public metadata, without its secret. */
export interface AgentTokenInfo {
  id: string;
  name: string;
  createdAt: number;
  lastUsedAt: number | null;
  expiresAt: number | null;
}

/** A member row in the admin list. */
export interface MemberSummary {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: number;
  lastActiveAt: number | null;
}

/** Public metadata for a one-time invite or password reset. */
export interface AccountLink {
  id: string;
  kind: 'invite' | 'reset';
  email: string | null;
  role: Role | null;
  userId: string | null;
  createdBy: string | null;
  createdAt: number;
  expiresAt: number;
  usedAt: number | null;
}

/** An expected account refusal, with the server's message and optional field. */
export class AccountError extends Error {
  override name = 'AccountError';

  /** Records a readable refusal from the account API. */
  constructor(
    message: string,
    public code: string,
    public field?: string,
  ) {
    super(message);
  }
}

const UNAVAILABLE = 'OpenStudio could not complete the request. Try again, or reload the page.';

/** Reads an account refusal without accepting a malformed envelope.
 * @throws AccountError for a readable refusal, or StoreUnavailableError for an unreadable answer.
 */
async function refuse(response: Response): Promise<never> {
  let body: unknown;
  try {
    body = await response.json();
  } catch (cause) {
    throw new StoreUnavailableError(UNAVAILABLE, { cause });
  }
  if (!isPlainObject(body) || !isPlainObject(body.error))
    throw new StoreUnavailableError(UNAVAILABLE);
  const error = body.error;
  if (typeof error.code !== 'string' || typeof error.message !== 'string')
    throw new StoreUnavailableError(UNAVAILABLE);
  const issue: unknown = Array.isArray(error.issues) ? error.issues[0] : undefined;
  const field = isPlainObject(issue) && typeof issue.path === 'string' ? issue.path : undefined;
  throw new AccountError(error.message, error.code, field);
}

/** Creates the profile, token and member API for a served accounts workspace.
 * @throws TypeError when the base URL is invalid.
 * @throws AccountError for account refusals; SignedOutError or ForbiddenError for access refusals.
 * @throws StoreStoppedError, StoreFolderChangedError or StoreUnavailableError for connection failures.
 */
export function createAccountsApi(options: {
  base: string;
  fetch: typeof fetch;
  token: StoreToken;
}) {
  const transport = createServedRequest(options.base, { ...options, allowErrorResponse: true });

  /** Sends one request and checks its account refusal.
   * @throws AccountError, SignedOutError, ForbiddenError or served transport failures.
   * @throws StoreUnavailableError when an answer cannot be read.
   */
  async function send(path: string, method = 'GET', body?: unknown): Promise<Response> {
    const response = await transport.request(path, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    if (!response.ok) return refuse(response);
    return response;
  }

  /** Reads a successful JSON answer.
   * @throws AccountError, access or transport failures, or StoreUnavailableError for unreadable JSON.
   */
  async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    const response = await send(path, method, body);
    try {
      return await response.json();
    } catch (cause) {
      throw new StoreUnavailableError(UNAVAILABLE, { cause });
    }
  }

  /** Sends a mutation whose successful response has no body.
   * @throws AccountError, access or transport failures.
   */
  async function empty(path: string, method: string, body?: unknown): Promise<void> {
    await send(path, method, body);
  }

  const memberPath = (id: string) => `/admin/members/${encodeURIComponent(id)}`;
  return {
    me: () => request<AccountProfile>('/me'),
    changePassword: (input: { current: string; next: string }) =>
      empty('/me/password', 'POST', input),
    listTokens: () => request<AgentTokenInfo[]>('/me/tokens'),
    createToken: (input: { name: string; expiresAt: number | null }) =>
      request<{ token: string; info: AgentTokenInfo }>('/me/tokens', 'POST', input),
    revokeToken: (id: string) => empty(`/me/tokens/${encodeURIComponent(id)}`, 'DELETE'),
    listMembers: () => request<MemberSummary[]>('/admin/members'),
    changeRole: (id: string, role: Role) =>
      request<Pick<AccountProfile, 'id' | 'name' | 'email' | 'role'>>(
        `${memberPath(id)}/role`,
        'PUT',
        { role },
      ),
    removeMember: (id: string) => empty(memberPath(id), 'DELETE'),
    createReset: (id: string) =>
      request<{ url: string; expiresAt: number }>(`${memberPath(id)}/reset`, 'POST'),
    listInvites: () => request<AccountLink[]>('/admin/invites'),
    createInvite: (input: { email: string; role: Role }) =>
      request<{ url: string; expiresAt: number; invite: AccountLink }>(
        '/admin/invites',
        'POST',
        input,
      ),
    revokeInvite: (id: string) => empty(`/admin/invites/${encodeURIComponent(id)}`, 'DELETE'),
  };
}

/** The operations available to accounts screens. */
export type AccountsApi = ReturnType<typeof createAccountsApi>;
