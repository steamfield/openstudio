/** Scopes row sharing to one chart session, destination and immutable source. */
import type { ModelClient } from '@openstudio/assistant/model-client';
import { PROVIDERS } from '@openstudio/assistant/providers';
import { acceptedSource, matchesAcceptedSource } from '@openstudio/core/opendata/accepted-source';
import type { StudioProject } from '@openstudio/core/project';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import { ROWS_BLOCKED } from './assistant-copy';
import type { Connection, OrganizationView, SessionDeps } from './assistant-session';
import {
  acceptedRows,
  replySources,
  resolveRows,
  type SharingRecord,
  scopeFor,
  sharingSource,
} from './row-permission';

/** A failed policy read offers a way to try again. */
export const ROWS_UNAVAILABLE =
  'Row sharing is paused until workspace settings are available. Reopen the assistant to try again.';

/** Absence of a restriction means the author may choose to share. */
export function rowRestriction(workspace: boolean, policy: OrganizationView | undefined) {
  if (rowsPermitted(workspace, policy)) return;
  if (!policy) return 'Loading workspace sharing settings.';
  return policy.status === 'unavailable' || policy.error ? ROWS_UNAVAILABLE : ROWS_BLOCKED;
}

/** Identity captured at the start of a chart request. */
export interface RowGrant {
  session: object;
  conversation: number;
  connection: Connection;
  project: StudioProject;
}

/** A failed or pending workspace policy read cannot authorize a share. */
export function rowsPermitted(workspace: boolean, policy: OrganizationView | undefined): boolean {
  return (
    !workspace || (!!policy && policy.status !== 'unavailable' && !policy.error && policy.rows)
  );
}

/** Chart edits retain the immutable source. Independent map points are also row data. */
function pointRows(project: StudioProject) {
  return 'points' in project.spec ? project.spec.points?.data : undefined;
}

/**
 * Reopening the panel can recreate the same provider connection.
 * Neither a new endpoint nor a different model inherits a pending decision.
 */
export function sameConnection(before: Connection, now: Connection): boolean {
  return (
    before.state === 'connected' &&
    now.state === 'connected' &&
    before.key.provider === now.key.provider &&
    before.key.baseUrl === now.key.baseUrl &&
    before.organization === now.organization &&
    before.model === now.model
  );
}

/** Whether the next round still belongs to the granted context. */
export function sameRowContext(grant: RowGrant, current: RowGrant): boolean {
  return (
    grant.session === current.session &&
    grant.conversation === current.conversation &&
    sameConnection(grant.connection, current.connection) &&
    grant.project.source === current.project.source &&
    grant.project.dataOrigin === current.project.dataOrigin &&
    pointRows(grant.project) === pointRows(current.project)
  );
}

/** A model switch at the same provider keeps chart consent. A route or endpoint change does not. */
export function rowDestination(connection: Connection) {
  if (connection.state !== 'connected') return;
  const { provider, baseUrl } = connection.key;
  if (provider === 'custom') {
    const endpoint = baseUrl && URL.parse(baseUrl);
    if (!endpoint || endpoint.username || endpoint.password || endpoint.search || endpoint.hash)
      return;
    return endpoint.href;
  }
  const name = PROVIDERS[provider].label;
  return connection.organization ? `${name} through this workspace’s server` : name;
}

/** Checks permissions immediately before the adapter can send a turn, including retries. */
export function guardedClient(
  client: ModelClient,
  permitted: (signal: AbortSignal) => Promise<boolean>,
): ModelClient {
  return {
    provider: client.provider,
    checkKey: (signal) => client.checkKey(signal),
    listModels: (signal) => client.listModels(signal),
    userMessage: (text) => client.userMessage(text),
    assistantMessage: (text) => client.assistantMessage(text),
    toolResults: (results) => client.toolResults(results),
    async *streamTurn(request, signal) {
      if (!(await permitted(signal)))
        throw new DOMException('Sharing permission changed.', 'AbortError');
      signal.throwIfAborted();
      yield* client.streamTurn(request, signal);
    },
  };
}

/** Tracks the approvals for this editor until the author switches charts or members. */
export function chartGrants(deps: SessionDeps, initial: AssistantRecord) {
  const chart = deps.commands.chart?.id ?? crypto.randomUUID();
  const owner = deps.rowDefaults?.owner ?? crypto.randomUUID();
  let openingId: string | undefined;
  let opened = false;
  let preference = deps.rowDefaults?.read();
  let record: SharingRecord = initial;
  let imported: { project: StudioProject; fields: SharingRecord } | undefined;
  let ask = false;
  const rows = replySources();
  const images = replySources();
  let pendingRows = false;
  let pendingImages = false;
  let snapshot:
    | {
        project: StudioProject;
        digest?: string;
        verified?: boolean;
        accepted: SharingRecord['acceptedPublicSource'];
      }
    | undefined;

  function context(
    project: StudioProject,
    connection: Connection,
    policy?: string,
    grant?: boolean,
  ) {
    const accepted = record.acceptedPublicSource;
    if (snapshot?.project !== project || snapshot.accepted !== accepted)
      snapshot = { project, accepted };
    const source = snapshot;
    return {
      owner,
      chart,
      project,
      connection,
      record,
      policy,
      grant,
      default: preference,
      destination: rowDestination(connection),
      get source() {
        return (source.digest ??= sharingSource(project));
      },
      get verified() {
        return (source.verified ??= matchesAcceptedSource(project, accepted));
      },
    };
  }

  function accept(
    before: ReturnType<typeof context>,
    current: StudioProject,
    revision: boolean,
    pending: boolean,
  ) {
    imported = undefined;
    rows.clear();
    images.clear();
    preference = deps.rowDefaults?.read();
    record = acceptedRows(
      { ...before, default: preference },
      current,
      revision,
      pending ? openingId : undefined,
    );
    ask =
      !resolveRows(context(current, before.connection, before.policy)).send &&
      !!record.acceptedPublicSource &&
      record.rowChoice !== 'off' &&
      (!!record.rowScope || record.sendRows || !!preference?.destination);
    openingId = undefined;
    pendingRows = true;
    pendingImages = false;
  }

  function choose(input: ReturnType<typeof context>, kind: 'rows' | 'images', on: boolean) {
    const scope = on ? scopeFor(input, 'chart') : undefined;
    if (on && !scope) return false;
    imported = undefined;
    if (kind === 'images') {
      images.clear();
      record = { ...record, sendImages: on, imageScope: scope };
      pendingImages = true;
    } else {
      rows.clear();
      record = { ...record, sendRows: false, rowChoice: on ? 'on' : 'off', rowScope: scope };
      pendingRows = true;
      ask = false;
    }
    return true;
  }

  function followSource(current: ReturnType<typeof context>, before?: ReturnType<typeof context>) {
    const rowScope = rows.follow(record.rowScope, current, before);
    const imageScope = images.follow(record.imageScope, current, before);
    if (record.rowScope === rowScope && record.imageScope === imageScope) return false;
    const acceptedPublicSource =
      record.rowScope !== rowScope && rowScope?.via === 'public'
        ? acceptedSource(current.project)
        : record.acceptedPublicSource;
    record = { ...record, rowScope, imageScope, acceptedPublicSource };
    return true;
  }

  function savedFields(): SharingRecord {
    return {
      sendRows: record.sendRows,
      ...(record.rowChoice && { rowChoice: record.rowChoice }),
      ...(record.rowScope && { rowScope: record.rowScope }),
      ...(record.sendImages && { sendImages: true }),
      ...(record.imageScope && { imageScope: record.imageScope }),
      ...(record.acceptedPublicSource && { acceptedPublicSource: record.acceptedPublicSource }),
    };
  }

  return {
    context,
    accept,
    choose,
    savedFields,
    savedRows: rows.saved,
    savedImages: images.saved,
    followSource,
    get record() {
      return record;
    },
    get ask() {
      return ask;
    },
    get pendingRows() {
      return pendingRows;
    },
    get pendingImages() {
      return pendingImages;
    },
    refreshDefault() {
      preference = deps.rowDefaults?.read();
    },
    open() {
      // A render can be discarded while the lazy panel loads. Only the mounted session claims it.
      if (!opened && !deps.record) openingId = deps.rowDefaults?.take(chart);
      opened = true;
    },
    edited(pending: boolean, current: StudioProject) {
      if (!pending) openingId = undefined;
      if (deps.commands.getState().unsavedSince === null) pendingRows = pendingImages = false;
      if (imported?.project !== current) return false;
      record = { ...record, ...imported.fields };
      imported = undefined;
      pendingRows = pendingImages = true;
      return true;
    },
    replace(next: SharingRecord, beforeImport?: StudioProject) {
      // A paste or upload clears the transcript. Only Undo to that exact project
      // can bring back its permissions, and only until another sharing decision.
      imported =
        beforeImport && (record.rowScope || record.imageScope)
          ? { project: beforeImport, fields: savedFields() }
          : undefined;
      rows.clear();
      images.clear();
      record = next;
      openingId = undefined;
      pendingRows = pendingImages = ask = false;
    },
  };
}
