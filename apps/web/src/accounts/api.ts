/** Sends accounts requests through the served store's shared credential lifecycle. */
import type { ModelInfo } from '@openstudio/assistant/model-client';
import type {
  OrganizationAssistant,
  OrganizationModel,
  OrganizationProvider,
} from '@openstudio/assistant/proxy-wire';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { StoreUnavailableError } from '@openstudio/library/errors';
import { createHttpPublishing } from '@openstudio/library/http-publishing';
import { createServedRequest, type StoreToken } from '@openstudio/library/served-request';
import { isUsage, type MemberUsage } from './usage';

/** A member's workspace permissions. */
export type Role = 'admin' | 'member';

/** The signed-in member and workspace shown in account controls. */
export interface AccountProfile {
  id: string;
  name: string;
  email: string;
  role: Role;
  workspace: string | null;
  /** False when the server turned passwords off in favor of organization sign-in. */
  passwords: boolean;
  /** False for a member who joined through the organization and never set a password. */
  hasPassword: boolean;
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

/** A new link is returned even if its email could not be confirmed. */
export interface CreatedLink {
  url: string;
  expiresAt: number;
  delivery?: 'sent' | 'failed';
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

/** A completed portable snapshot and its destination. */
export interface Backup {
  format: 1;
  app: string;
  schema: number | null;
  createdAt: number;
  charts: number;
  deleted: number;
  files: number;
  bytes: number;
  name: string;
  path: string;
}
/** Operational facts exposed by the System route. */
export interface SystemStatus {
  version: string;
  url: { configured: string; current: string };
  storage: {
    folder: string;
    usedBytes: number;
    disk: { totalBytes: number; freeBytes: number } | null;
    warning: 'low' | null;
  };
  backups: { directory: string; command: string; last: Backup | null };
  database: { schema: number; bytes: number };
  process: { startedAt: number; rssBytes: number };
}
/** A credential's safe metadata. */
export interface ProviderKeyInfo {
  provider: OrganizationProvider;
  label: string;
  updatedAt: number;
  readable: boolean;
}
/** An organization model with its allowlist price. */
export type AllowedModel = OrganizationModel;
/** A provider's catalog entry. */
export type CatalogModel = ModelInfo;
/** Policy writable by an administrator. */
export interface AssistantPolicyInput {
  enabled: boolean;
  sendRows: boolean;
  ownKeys: boolean;
  defaultModel: OrganizationAssistant['defaultModel'];
  defaultWeeklyLimitUsd: number | null;
}
/** Full administrator settings including credentials and member overrides. */
export interface AssistantSettings extends AssistantPolicyInput {
  keys: ProviderKeyInfo[];
  models: AllowedModel[];
  limits: { memberId: string; weeklyUsd: number | null }[];
}
/** Weekly usage attributed to one provider model. */
export interface ModelUsage {
  provider: OrganizationProvider;
  model: string;
  spentUsd: number;
  inputTokens: number;
  outputTokens: number;
  turns: number;
}
/** Workspace usage ordered by spend, then member name and id. */
export interface WorkspaceAssistantUsage {
  weekStart: number;
  resetsAt: number;
  members: (Omit<MemberUsage, 'weekStart' | 'resetsAt'> & {
    models: ModelUsage[];
    memberId: string;
    name: string;
    current: boolean;
    limitSource: 'member' | 'default';
  })[];
}

/** Organization sign-in as the server reports it. It never carries the client secret. */
export interface SignInSettings {
  enabled: boolean;
  /** The configured OpenID Connect issuer, or null when the operator configured none. */
  issuer: string | null;
  /** The redirect address to register with the provider. */
  callback: string;
  /** True when the server's settings require organization sign-in. */
  only: boolean;
}

/**
 * Reads a sign-in settings answer, or returns null when it is incomplete, so a partial one can't
 * turn a switch on. A server from before organization-only omits `only`, which reads as false.
 */
function readSignInSettings(value: unknown): SignInSettings | null {
  if (
    !isPlainObject(value) ||
    typeof value.enabled !== 'boolean' ||
    !(value.issuer === null || typeof value.issuer === 'string') ||
    typeof value.callback !== 'string'
  )
    return null;
  const { only = false } = value;
  if (typeof only !== 'boolean') return null;
  return { enabled: value.enabled, issuer: value.issuer, callback: value.callback, only };
}

/**
 * Reads the signed-in member's profile, or returns null when the answer is not an object or its
 * `passwords` or `hasPassword` is not a boolean. A server from before organization-only omits `passwords` and
 * `hasPassword`, which then read as true.
 */
function readProfile(value: unknown): AccountProfile | null {
  if (!isPlainObject(value)) return null;
  const passwords = value.passwords ?? true;
  const hasPassword = value.hasPassword ?? true;
  if (typeof passwords !== 'boolean' || typeof hasPassword !== 'boolean') return null;
  return { ...(value as unknown as AccountProfile), passwords, hasPassword };
}

/** A visitor's pending demo access request as an admin sees it. It never carries the private token. */
export interface AccessRequest {
  id: string;
  name: string;
  email: string;
  organization: string;
  note: string;
  createdAt: number;
  status: 'pending';
}

/** An admin's answer to an access request. */
export type AccessDecision = 'approve' | 'decline';

const DECIDED_STATUS = { approve: 'approved', decline: 'declined' } as const;

/** Accepts only a complete pending request, so a malformed row can't be shown or decided. */
function isAccessRequest(value: unknown): value is AccessRequest {
  return (
    isPlainObject(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.email === 'string' &&
    typeof value.organization === 'string' &&
    typeof value.note === 'string' &&
    typeof value.createdAt === 'number' &&
    Number.isFinite(value.createdAt) &&
    value.status === 'pending'
  );
}

/** Keeps only the fields an admin may see, dropping anything else the answer carried. */
function accessRequestFields(request: AccessRequest): AccessRequest {
  const { id, name, email, organization, note, createdAt } = request;
  return { id, name, email, organization, note, createdAt, status: 'pending' };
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

/** Creates the accounts, system and assistant API for a served accounts workspace.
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
  async function send(
    path: string,
    method = 'GET',
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<Response> {
    const response = await transport.request(path, {
      method,
      signal,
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
  async function request<T>(
    path: string,
    method = 'GET',
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const response = await send(path, method, body, signal);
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

  /** Reads a checked member usage report.
   * @throws AccountError, access or transport failures, or StoreUnavailableError for an unreadable answer.
   */
  async function myAssistantUsage(): Promise<MemberUsage> {
    const body = await request<unknown>('/me/assistant-usage');
    if (!isUsage(body)) throw new StoreUnavailableError(UNAVAILABLE);
    return body;
  }

  /** Reads or changes organization sign-in and checks the answer's shape.
   * @throws AccountError, access or transport failures, or StoreUnavailableError for an unreadable answer.
   */
  async function signInSettings(enabled?: boolean): Promise<SignInSettings> {
    const body =
      enabled === undefined
        ? await request<unknown>('/admin/sign-in')
        : await request<unknown>('/admin/sign-in', 'PUT', { enabled });
    const settings = readSignInSettings(body);
    if (!settings) throw new StoreUnavailableError(UNAVAILABLE);
    return settings;
  }

  /** Reads the signed-in member's profile.
   * @throws AccountError, access or transport failures, or StoreUnavailableError for an unreadable answer.
   */
  async function me(): Promise<AccountProfile> {
    const profile = readProfile(await request<unknown>('/me'));
    if (!profile) throw new StoreUnavailableError(UNAVAILABLE);
    return profile;
  }

  /** Reads the demo's pending access requests, oldest first.
   * @throws AccountError, access or transport failures, or StoreUnavailableError for an unreadable answer.
   */
  async function listAccessRequests(): Promise<AccessRequest[]> {
    const body = await request<unknown>('/admin/access-requests');
    if (
      !isPlainObject(body) ||
      !Array.isArray(body.requests) ||
      !body.requests.every(isAccessRequest)
    )
      throw new StoreUnavailableError(UNAVAILABLE);
    return body.requests.map(accessRequestFields);
  }

  /** Records an approval or decline and checks the server recorded that same decision.
   * @throws AccountError when the request is unknown (`not_found`) or already decided (`conflict`).
   * @throws SignedOutError, ForbiddenError or transport failures.
   * @throws StoreUnavailableError when the answer is unreadable or names another request or decision.
   */
  async function decideAccessRequest(id: string, decision: AccessDecision): Promise<void> {
    const body = await request<unknown>(
      `/admin/access-requests/${encodeURIComponent(id)}/${decision}`,
      'POST',
    );
    if (!isPlainObject(body) || body.id !== id || body.status !== DECIDED_STATUS[decision])
      throw new StoreUnavailableError(UNAVAILABLE);
  }

  const memberPath = (id: string) => `/admin/members/${encodeURIComponent(id)}`;
  return {
    publishing: createHttpPublishing(options),
    systemStatus: () => request<SystemStatus>('/admin/system'),
    takeBackup: () => request<Backup>('/backups', 'POST'),
    assistantConfig: () => request<OrganizationAssistant>('/assistant'),
    myAssistantUsage,
    assistantSettings: () => request<AssistantSettings>('/admin/assistant'),
    setAssistantPolicy: (input: AssistantPolicyInput) =>
      request<AssistantSettings>('/admin/assistant', 'PUT', input),
    putProviderKey: (provider: OrganizationProvider, key: string) =>
      request<ProviderKeyInfo>(`/admin/assistant/keys/${encodeURIComponent(provider)}`, 'PUT', {
        key,
      }),
    deleteProviderKey: (provider: OrganizationProvider) =>
      empty(`/admin/assistant/keys/${encodeURIComponent(provider)}`, 'DELETE'),
    assistantCatalog: (provider: OrganizationProvider, signal?: AbortSignal) =>
      request<CatalogModel[]>(
        `/admin/assistant/catalog/${encodeURIComponent(provider)}`,
        'GET',
        undefined,
        signal,
      ),
    replaceAllowedModels: (models: AllowedModel[]) =>
      request<AllowedModel[]>('/admin/assistant/models', 'PUT', { models }),
    setMemberLimit: (memberId: string, weeklyUsd: number | null) =>
      request<{ memberId: string; weeklyUsd: number | null }>(
        `/admin/assistant/limits/${encodeURIComponent(memberId)}`,
        'PUT',
        { weeklyUsd },
      ),
    clearMemberLimit: (memberId: string) =>
      empty(`/admin/assistant/limits/${encodeURIComponent(memberId)}`, 'DELETE'),
    workspaceUsage: (week?: number) =>
      request<WorkspaceAssistantUsage>(
        `/admin/assistant/usage${week === undefined ? '' : `?week=${encodeURIComponent(week)}`}`,
      ),
    signInSettings: () => signInSettings(),
    setSignInEnabled: (enabled: boolean) => signInSettings(enabled),
    me,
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
    createReset: (id: string) => request<CreatedLink>(`${memberPath(id)}/reset`, 'POST'),
    listInvites: () => request<AccountLink[]>('/admin/invites'),
    createInvite: (input: { email: string; role: Role }) =>
      request<CreatedLink & { invite: AccountLink }>('/admin/invites', 'POST', input),
    revokeInvite: (id: string) => empty(`/admin/invites/${encodeURIComponent(id)}`, 'DELETE'),
    listAccessRequests,
    decideAccessRequest,
  };
}

/** The operations available to accounts screens. */
export type AccountsApi = ReturnType<typeof createAccountsApi>;
