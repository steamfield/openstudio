/** Opens stored charts and serializes the writes from one editor. */

import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import {
  type SerializedProject,
  type StudioProject,
  serializeProject,
  serializeProjectWithSize,
} from '@openstudio/core/project';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { type AssistantRecord, parseAssistantRecord } from '@openstudio/library/assistant-record';
import type { ChartPerson } from '@openstudio/library/chart-person';
import { recordFor, withThumbnail } from '@openstudio/library/chart-record';
import {
  ForbiddenError,
  SignedOutError,
  StaleWriteError,
  StoreFolderChangedError,
  StoreFullError,
  StoreStoppedError,
} from '@openstudio/library/errors';
import { type StoreLocation, served } from '@openstudio/library/location';
import { type ReadChartResult, readChart } from '@openstudio/library/read-chart';
import { thumbnailFor } from '@openstudio/library/thumbnail';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { requestPersistence } from '../store/persistence';
import {
  type AgentChange,
  announceChartWrite,
  onLibraryChange,
  onStoreReconnect,
} from './library-events';
import { storeWords } from './store-words';

/** The outcome of trying to open one chart from the library. */
export type OpenedChart =
  | (ReadChartResult & { assistant?: AssistantRecord; projectId?: string })
  | { status: 'missing'; id: string };

/**
 * Reads and migrates one chart without writing back to the library.
 * @throws {StoreUnavailableError} When the store cannot read the chart.
 */
export async function openChart(store: ChartStore, id: string): Promise<OpenedChart> {
  const record = await store.get(id);
  if (!record || record.meta.deletedAt !== undefined) return { status: 'missing', id };
  const opened = readChart(record);
  if (opened.status !== 'ready') return opened;
  return {
    ...opened,
    ...(record.assistant != null && { assistant: record.assistant }),
    ...(record.meta.projectId && { projectId: record.meta.projectId }),
  };
}

/** The outcome of saving a chart at its last known revision. */
export type SaveResult =
  | { status: 'saved'; meta: ChartMeta }
  | { status: 'conflict'; current: ChartMeta }
  | { status: 'full' | 'failed'; message: string }
  | { status: 'stopped'; message: string; signedOut?: true };

/** The one revision-aware writer for an open chart. */
export interface ChartSession {
  readonly id: string;
  readonly location: StoreLocation;
  /** Follows saved outside revisions until the returned unsubscribe is called. */
  followChanges(observer: {
    hasUnsavedEdits(): boolean;
    reload(
      project: StudioProject,
      change?: AgentChange,
      editor?: ChartPerson,
    ): boolean | Promise<boolean>;
  }): () => void;
  /** Saves when the revision still matches; null clears the assistant record, undefined keeps it. */
  save(project: StudioProject, assistant?: AssistantRecord | null): Promise<SaveResult>;
  /** Saves against the revision the author approved, even if a later save found a new conflict.
   * Without an explicit revision, uses the last conflict or the live revision before any conflict.
   */
  overwrite(
    project: StudioProject,
    assistant?: AssistantRecord | null,
    approvedRevision?: number,
  ): Promise<SaveResult>;
  /**
   * The store revision this tab last saved or reloaded: the one its open project was acknowledged
   * at once no save is pending. Publishing names it so the server builds exactly what this tab saw.
   */
  revision(): number;
}

/** The save notice's sentence: a refusal's or store failure's own message, else a fixed one. */
function saveFailureMessage(error: unknown, location: StoreLocation): string {
  return error instanceof ProjectFormatError ||
    error instanceof ImportRefusedError ||
    error instanceof StoreFolderChangedError ||
    error instanceof ForbiddenError
    ? error.message
    : storeWords(location).saveFailed;
}

/** Classifies a refused save while retaining the reason a served store stopped. */
function saveFailure(error: unknown, location: StoreLocation): SaveResult {
  if (error instanceof StaleWriteError) {
    if (!error.current || error.current.deletedAt !== undefined)
      return { status: 'failed', message: storeWords(location).deleted };
    return { status: 'conflict', current: error.current };
  }
  if (error instanceof StoreFullError)
    return { status: 'full', message: storeWords(location).full };
  if (error instanceof StoreStoppedError && served(location))
    return {
      status: 'stopped',
      message: error.message,
      ...(error instanceof SignedOutError ? { signedOut: true } : {}),
    };
  if (
    !(
      error instanceof ForbiddenError ||
      error instanceof StoreFolderChangedError ||
      error instanceof ProjectFormatError ||
      error instanceof ImportRefusedError
    )
  )
    console.error('Could not save the chart.', error);
  return { status: 'failed', message: saveFailureMessage(error, location) };
}

/**
 * Reads what a save checks before it writes. A plain save reads only the metadata, since the
 * revision check and `put` guard the rest; the body is read only for "Keep this tab's version"
 * or when the stored status says the chart cannot be read. When it reads the record it also
 * reports whether an assistant record is stored.
 */
async function readLiveMeta(
  store: ChartStore,
  id: string,
  overwrite: boolean,
  location: StoreLocation,
): Promise<{ meta: ChartMeta; holdsAssistant?: boolean } | { failure: string }> {
  if (!overwrite) {
    const meta = await store.getMeta(id);
    if (!meta || meta.deletedAt !== undefined) return { failure: storeWords(location).deleted };
    if (meta.status === 'ok') return { meta };
  }
  const record = await store.get(id);
  if (!record || record.meta.deletedAt !== undefined)
    return { failure: storeWords(location).deleted };
  const readable = readChart(record);
  return readable.status === 'ready' ||
    (overwrite && served(location) && readable.status === 'damaged')
    ? { meta: record.meta, holdsAssistant: record.assistant != null }
    : { failure: readable.reason };
}

/** One queued project and the conflict revision its author chose to replace. */
interface PendingSave {
  project: StudioProject;
  overwrite: boolean;
  overwriteRevision?: number;
  assistant?: AssistantRecord | null;
  completion: PromiseWithResolvers<SaveResult>;
}

const persistenceRequested = new WeakSet<ChartStore>();

function requestChartPersistence(store: ChartStore, location: StoreLocation): void {
  if (location.kind !== 'browser' || persistenceRequested.has(store)) return;
  persistenceRequested.add(store);
  void requestPersistence();
}

/**
 * Opens a writer for a readable chart. Caller-meta stores get a thumbnail from
 * `deps.thumbnail` or `thumbnailFor`; the HTTP server derives its own metadata.
 * Successful saves are announced to other tabs.
 */
export function createChartSession(
  store: ChartStore,
  opened: Extract<OpenedChart, { status: 'ready' }>,
  deps: {
    now(): number;
    thumbnail?(spec: SupportedSpec): string | null;
    assistant?(): AssistantRecord | null | undefined;
    unavailableReason?: string | null;
  } = { now: Date.now },
  location: StoreLocation,
): ChartSession {
  const { id } = opened;
  const renderThumbnail = deps.thumbnail ?? thumbnailFor;
  let revision = opened.revision;
  let conflictRevision: number | undefined;
  let inFlight = false;
  let pending: PendingSave | undefined;
  let outsideRevision: number | null | undefined;
  const outsideChanges = new Map<number, AgentChange>();
  const outsideEditors = new Map<number, ChartPerson>();
  let observer: Parameters<ChartSession['followChanges']>[0] | undefined;
  let refreshing = false;
  // Whether this editor last saw an assistant record in the store. A null record clears one,
  // so a chart that never had one skips the clear (an extra request in a folder).
  let storeHasAssistant = opened.assistant !== undefined;

  async function refreshOutside() {
    if (inFlight || refreshing || !observer || outsideRevision === undefined) return;
    const currentObserver = observer;
    const eventRevision = outsideRevision;
    outsideRevision = undefined;
    if (eventRevision !== null && eventRevision <= revision) return;
    if (currentObserver.hasUnsavedEdits()) {
      outsideChanges.clear();
      outsideEditors.clear();
      return;
    }
    const previousRevision = revision;
    refreshing = true;
    try {
      const chart = await openChart(store, id);
      if (
        observer === currentObserver &&
        !inFlight &&
        !currentObserver.hasUnsavedEdits() &&
        revision === previousRevision &&
        chart.status === 'ready' &&
        chart.revision > revision
      ) {
        // Every revision since our snapshot must carry one client's and member's agent batch.
        // A file edit, missed event or different client or member breaks attribution.
        // The store serves only the latest revision, so skipped batches become one labelled step.
        let change: AgentChange | undefined;
        const firstEditorId = outsideEditors.get(revision + 1)?.id;
        for (let next = revision + 1; next <= chart.revision; next++) {
          const batch = outsideChanges.get(next);
          if (
            !batch?.changes.length ||
            (change && change.by !== batch.by) ||
            outsideEditors.get(next)?.id !== firstEditorId
          ) {
            change = undefined;
            break;
          }
          change = { by: batch.by, changes: [...(change?.changes ?? []), ...batch.changes] };
        }
        let editor: ChartPerson | undefined;
        for (let next = revision + 1; next <= chart.revision; next++) {
          const person = outsideEditors.get(next);
          if (!person || (editor && editor.id !== person.id)) {
            editor = undefined;
            break;
          }
          editor = person;
        }
        if (await currentObserver.reload(chart.project, change, editor)) {
          revision = chart.revision;
          for (const seen of outsideChanges.keys()) {
            if (seen <= revision) outsideChanges.delete(seen);
          }
          for (const seen of outsideEditors.keys()) {
            if (seen <= revision) outsideEditors.delete(seen);
          }
        }
      }
    } catch (error) {
      console.warn('Could not reload the chart changed outside the editor.', error);
    } finally {
      refreshing = false;
      if (outsideRevision !== undefined) void refreshOutside();
    }
  }

  async function resolveConflict(
    project: StudioProject,
    assistant?: AssistantRecord | null,
    body?: string,
  ): Promise<SaveResult> {
    try {
      const record = await store.get(id);
      if (!record || record.meta.deletedAt !== undefined)
        return { status: 'failed', message: storeWords(location).deleted };
      const chart = readChart(record);
      if (
        chart.status === 'ready' &&
        serializeProject(chart.project) === (body ?? serializeProject(project))
      ) {
        if (
          assistant !== undefined &&
          JSON.stringify(record.assistant ?? null) !==
            JSON.stringify(assistant === null ? null : parseAssistantRecord(assistant))
        )
          await store.putAssistant(id, assistant);
        if (assistant !== undefined) storeHasAssistant = assistant !== null;
        revision = record.meta.revision;
        return { status: 'saved', meta: record.meta };
      }
      return { status: 'conflict', current: record.meta };
    } catch (error) {
      return saveFailure(error, location);
    }
  }

  async function write(
    project: StudioProject,
    overwrite: boolean,
    requested?: AssistantRecord | null,
    overwriteRevision?: number,
  ): Promise<SaveResult> {
    let assistant = requested;
    let meta: ChartMeta;
    let serialized: SerializedProject | undefined;
    try {
      const live = await readLiveMeta(store, id, overwrite, location);
      if ('failure' in live) return { status: 'failed', message: live.failure };
      if (live.holdsAssistant !== undefined) storeHasAssistant = live.holdsAssistant;
      if (requested === null && !storeHasAssistant) assistant = undefined;
      const current = live.meta;
      if (!overwrite && current.revision !== revision) return resolveConflict(project, requested);

      serialized = serializeProjectWithSize(project);
      const { body, bytes } = serialized;
      // The HTTP store ignores caller metadata and derives it from the body.
      const nextMeta =
        store.kind === 'http'
          ? current
          : withThumbnail(
              recordFor(project, current, deps.now(), bytes),
              renderThumbnail(project.spec),
            );
      meta = await store.put(
        { meta: nextMeta, body, ...(assistant === undefined ? {} : { assistant }) },
        { expectedRevision: overwrite ? (overwriteRevision ?? current.revision) : revision },
      );
    } catch (error) {
      const failed = saveFailure(error, location);
      return failed.status === 'conflict'
        ? resolveConflict(project, requested, serialized?.body)
        : failed;
    }
    revision = meta.revision;
    if (assistant !== undefined) storeHasAssistant = assistant !== null;
    if (deps.unavailableReason == null) requestChartPersistence(store, location);
    announceChartWrite(id, meta.revision, location);
    return { status: 'saved', meta };
  }

  async function drain() {
    inFlight = true;
    while (pending) {
      const { project, overwrite, overwriteRevision, assistant, completion } = pending;
      pending = undefined;
      const result = await write(project, overwrite, assistant, overwriteRevision);
      if (result.status === 'conflict') conflictRevision = result.current.revision;
      else if (result.status === 'saved') conflictRevision = undefined;
      completion.resolve(result);
    }
    inFlight = false;
    // Let the save's completion mark its project saved before examining held events.
    queueMicrotask(() => void refreshOutside());
  }

  function queue(
    project: StudioProject,
    overwrite: boolean,
    assistant = deps.assistant?.(),
    approvedRevision = conflictRevision,
  ): Promise<SaveResult> {
    const completion = pending?.completion ?? Promise.withResolvers<SaveResult>();
    // An explicit keep still applies when a newer edit replaces its queued snapshot.
    pending = {
      project,
      assistant: assistant === undefined ? undefined : structuredClone(assistant),
      overwrite: overwrite || (pending?.overwrite ?? false),
      overwriteRevision: overwrite ? approvedRevision : pending?.overwriteRevision,
      completion,
    };
    if (!inFlight) void drain();
    return completion.promise;
  }

  return {
    id,
    location,
    followChanges(nextObserver) {
      if (!served(location)) return () => {};
      observer = nextObserver;
      const unsubscribe = onLibraryChange((changedId, changedRevision, change, editor) => {
        if (changedId !== id || (changedRevision !== null && changedRevision <= revision)) return;
        if (changedRevision !== null && change) outsideChanges.set(changedRevision, change);
        if (changedRevision !== null && editor) outsideEditors.set(changedRevision, editor);
        // Announcements and the stream can arrive in different orders. Retain the newest
        // held revision; null means a reconnect or a write whose revision is unknown.
        outsideRevision =
          changedRevision === null || outsideRevision === null
            ? null
            : Math.max(outsideRevision ?? 0, changedRevision);
        void refreshOutside();
      });
      const stopReconnect = onStoreReconnect(() => {
        outsideChanges.clear();
        outsideEditors.clear();
        outsideRevision = null;
        void refreshOutside();
      });
      outsideRevision = null;
      void refreshOutside();
      return () => {
        stopReconnect();
        unsubscribe();
        if (observer === nextObserver) observer = undefined;
      };
    },
    save: (project, assistant) => queue(project, false, assistant),
    overwrite: (project, assistant, approvedRevision) =>
      queue(project, true, assistant, approvedRevision),
    revision: () => revision,
  };
}
