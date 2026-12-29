/** Resolves the chart's permissions and binds them to the rows the author approved. */
import { pointsShareMapRows } from '@openstudio/core/geography/predicates';
import { acceptedSource, matchesAcceptedSource } from '@openstudio/core/opendata/accepted-source';
import type { StudioProject } from '@openstudio/core/project';
import type { AssistantRecord, SharingScope } from '@openstudio/library/assistant-record';
import { ROWS_BLOCKED } from './assistant-copy';
import type { RowDefault } from './row-default';

/** The controls next to Send and the permission used to build the request. */
export interface RowSharing {
  state: 'off' | 'chart' | 'public' | 'blocked';
  send: boolean;
  confirm?: boolean;
  destination?: string;
  defaultOn?: boolean;
  temporary?: boolean;
  local?: boolean;
  ask?: boolean;
  canDefault?: boolean;
}

/** The settings that survive closing the chart. */
export type SharingRecord = Pick<
  AssistantRecord,
  'sendRows' | 'rowChoice' | 'rowScope' | 'sendImages' | 'imageScope' | 'acceptedPublicSource'
>;

/** Prepared symbols follow the map's source. Only separate point data needs its own grant. */
export function pointRows({ spec, geography }: StudioProject) {
  if ('points' in spec && spec.points && !pointsShareMapRows(spec, geography))
    return spec.points.data;
}

/** The chart's source identity includes independent map points even on private charts. */
export function sharingSource(project: StudioProject) {
  const { dataOrigin } = project;
  const points = pointRows(project);
  // Use the same synchronous digest as acceptedSource for private snapshots. This input
  // exists only for hashing and never serves as evidence that a query was accepted.
  return acceptedSource({
    ...project,
    dataOrigin: {
      kind: 'opendata',
      datasets: [],
      title: '',
      url: '',
      retrievedAt: '',
      sql: JSON.stringify([dataOrigin?.datasets, dataOrigin?.retrievedAt, dataOrigin?.sql, points]),
      params: dataOrigin?.params ?? [],
    },
  })!.fingerprint;
}

interface RowSources {
  policy?: string;
  grant?: boolean;
  record: SharingRecord;
  source: string;
  verified: boolean;
  chart: string;
  owner: string;
  destination?: string;
  default?: RowDefault;
}

/** The chart, member, source and provider must still be the ones that were approved. */
export function matchesScope(scope: SharingScope | undefined, context: RowSources) {
  return (
    !!scope &&
    scope.chart === context.chart &&
    scope.owner === context.owner &&
    scope.source === context.source &&
    scope.destination === context.destination &&
    (scope.via === 'chart' || context.verified)
  );
}

/** A default controls only the future-chart switch. It cannot authorize this request. */
export function resolveRows(context: RowSources): RowSharing {
  const { record, policy, grant, destination, default: preference } = context;
  const saved = record.rowChoice === 'on' && matchesScope(record.rowScope, context);
  const send = !policy && (grant ?? saved);
  const state =
    policy === ROWS_BLOCKED
      ? 'blocked'
      : !send || !saved
        ? 'off'
        : record.rowScope?.via === 'public'
          ? 'public'
          : 'chart';
  return {
    state,
    send,
    destination,
    confirm:
      !policy && grant === undefined && !send && (record.sendRows || record.rowChoice === 'on'),
    defaultOn: !!destination && preference?.destination === destination,
    temporary: preference?.temporary,
  };
}

/** Captures an explicit approval, or the approval inherited during acceptance. */
export function scopeFor(
  { owner, chart, source, destination }: RowSources,
  via: SharingScope['via'],
) {
  if (!destination) return;
  return { version: 1 as const, owner, chart, source, destination, via };
}

/** Only an approved revision of a verified source may carry an existing grant forward. */
export function acceptedRows(
  before: RowSources,
  current: StudioProject,
  revision: boolean,
  openingId?: string,
): SharingRecord {
  const { record, default: preference } = before;
  const acceptedPublicSource = acceptedSource(current);
  const next: SharingRecord = {
    sendRows: record.sendRows,
    rowChoice: record.rowChoice,
    rowScope: record.rowScope,
    acceptedPublicSource,
  };
  if (
    !acceptedPublicSource ||
    !matchesAcceptedSource(current, acceptedPublicSource) ||
    before.policy
  )
    return next;
  const refresh =
    revision &&
    before.verified &&
    resolveRows(before).send &&
    JSON.stringify(record.acceptedPublicSource?.datasets) ===
      JSON.stringify(acceptedPublicSource.datasets);
  const inherit =
    openingId &&
    preference?.id === openingId &&
    preference.destination === before.destination &&
    !record.rowChoice &&
    !record.sendRows &&
    !record.acceptedPublicSource;
  if (!refresh && !inherit) return next;
  const via = refresh ? record.rowScope?.via : 'public';
  const rowScope = via && scopeFor({ ...before, source: sharingSource(current) }, via);
  return rowScope ? { ...next, sendRows: false, rowChoice: 'on', rowScope } : next;
}

/** Remembers only source versions reached under one uninterrupted chart permission. */
export function replySources() {
  const approved = new Set<string>();

  function follow(scope: SharingScope | undefined, current: RowSources, before?: RowSources) {
    if (!scope || (!before && !approved.size) || scope.source === current.source) return scope;
    if (before) {
      if (!matchesScope(scope, before)) return scope;
      approved.add(scope.source);
      approved.add(current.source);
    } else if (!approved.has(current.source)) return scope;
    return { ...scope, source: current.source };
  }

  function saved(scope: SharingScope | undefined, current: RowSources) {
    if (matchesScope(scope, current)) return true;
    // Autosave can still hold the pre-edit scope. A missing or unrelated scope is a revocation.
    return (
      !!scope &&
      approved.has(scope.source) &&
      approved.has(current.source) &&
      matchesScope({ ...scope, source: current.source }, current)
    );
  }

  return { follow, saved, clear: () => approved.clear() };
}
