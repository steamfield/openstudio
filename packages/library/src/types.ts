/**
 * The library's storage contract: chart metadata and serialized project
 * bodies, behind one interface that IndexedDB, memory and (with RFC 12) a
 * server implement. Filing never changes a chart body. Types only.
 */

import type { ReplyChange } from '@openstudio/core/assistant/transcript';
import type { AssistantRecord } from './assistant-record';
import type { ChartPerson } from './chart-person';
import type { ProjectStore } from './projects';
import type { SearchFields } from './search-fields';

/** What the library lists about a chart; never the project body. */
export interface ChartMeta {
  id: string;
  title: string;
  /** Current filing, joined by the store. */
  projectId?: string;
  /** Absent on older rows until backfilled. */
  search?: SearchFields;
  /** From CHART_TYPE_LABELS: "Line chart", "Table", "Map", "Custom chart". */
  typeLabel: string;
  /** Accounts mode: who created the chart; absent for charts that predate attribution. */
  createdBy?: ChartPerson;
  /** Accounts mode: who wrote the stored version; absent when the file changed outside a member's save. */
  updatedBy?: ChartPerson;
  createdAt: number;
  updatedAt: number;
  /** 1 on first put, +1 on each put, delete and restore. */
  revision: number;
  /** UTF-8 bytes of the body. */
  bytes: number;
  /** The envelope version in the body, or null when unreadable. */
  formatVersion: number | null;
  status: 'ok' | 'damaged' | 'newer';
  /** Why a damaged or newer chart cannot open, in words. */
  statusReason?: string;
  /** SVG text. Missing or empty entries use the type drawing. */
  thumbnail?: string;
  /** The id of the theme the chart follows (RFC 10), always written by recordFor, undefined included. */
  themeId?: string;
  /**
   * True only while the chart is a table waiting for its first data (`isPendingData`); absent
   * otherwise, and absent on rows written before the flag existed, which claim nothing either way.
   */
  pendingData?: boolean;
  /** Set by delete; cleared by restore. */
  deletedAt?: number;
}

/** A chart as stored: metadata and the serialized version 2 project text. */
export interface ChartRecord {
  meta: ChartMeta;
  body: string;
  /** Undefined preserves stored state on put; null clears it; a value replaces it. */
  assistant?: AssistantRecord | null;
  /** Set on a read when a stored conversation exists but can't be read. Ignored on put. */
  assistantUnreadable?: true;
}

/** Options for {@link ChartStore.list}. */
export interface ListOptions {
  /** Include soft-deleted charts too. */
  includeDeleted?: boolean;
}

/** Options for {@link ChartStore.put}. */
export interface PutOptions {
  /** The revision last read; null means "must not exist yet"; omitted means unconditional. */
  expectedRevision?: number | null;
  /** The member writing; stores that emit events put it on the changed event; others ignore it. */
  editor?: ChartPerson;
  /** Agent changes accompanying a write; stores may ignore this metadata. */
  origin?: { by: string; changes: ReplyChange[] };
}

/** Options for {@link ChartStore.purge}. */
export interface PurgeOptions {
  /** Chart IDs to retain even when their deletion has expired. */
  keep?: readonly string[];
  /** Restrict permanent deletion to the confirmed ids. */
  only?: readonly string[];
}

/** The library's storage. The RFC 12 server implements the same interface. */
export interface ChartStore {
  readonly projects: ProjectStore;
  /** Browser-only backfill of search fields and outdated thumbnails. */
  backfillSearch?(
    progress: (done: number, total: number) => void,
    signal: AbortSignal,
  ): Promise<void>;
  readonly kind: 'indexeddb' | 'memory' | 'file' | 'http';
  /** Metadata of every chart, newest `updatedAt` first; reads no bodies. */
  list(options?: ListOptions): Promise<ChartMeta[]>;
  /**
   * The chart with its body and assistant state, or null; deleted charts too.
   * Unreadable assistant state is omitted and logged without its contents.
   */
  get(id: string): Promise<ChartRecord | null>;
  /** The chart's metadata without reading its body, or null; deleted charts too. */
  getMeta(id: string): Promise<ChartMeta | null>;
  /**
   * Writes meta and body in one transaction and returns the stored meta.
   * The stored chart supplies the deletion state. New charts start live.
   * The HTTP store writes assistant state after the chart; a failed assistant write leaves the chart saved.
   * @throws {StaleWriteError} When `expectedRevision` does not match or the conditional put targets a deleted chart.
   * @throws {StoreFullError} When storage refuses the write for space.
   * @throws {AssistantRecordError} When supplied assistant state is malformed.
   */
  put(record: ChartRecord, options?: PutOptions): Promise<ChartMeta>;
  /**
   * Reads assistant state without reading the project body; null means none is stored.
   * @throws {ChartNotFoundError} When no chart has `id`.
   * @throws {StoreUnavailableError} When the store cannot read the record.
   */
  getAssistant(id: string): Promise<AssistantRecord | null>;
  /**
   * Replaces or clears assistant state without changing the chart revision.
   * @throws {ChartNotFoundError} When no chart has `id`.
   * @throws {AssistantRecordError} When the assistant record is malformed.
   * @throws {StoreFullError} When storage refuses the write for space.
   * @throws {StoreUnavailableError} When the store cannot write the record.
   */
  putAssistant(id: string, assistant: AssistantRecord | null): Promise<void>;
  /**
   * Soft delete: sets `deletedAt` to `at`.
   * @throws {ChartNotFoundError} When no chart has `id`.
   */
  delete(id: string, at: number): Promise<void>;
  /**
   * Clears `deletedAt`.
   * @throws {ChartNotFoundError} When no chart has `id`.
   */
  restore(id: string): Promise<void>;
  /** Removes charts deleted before `before` except retained IDs and returns how many. */
  purge(before: number, options?: PurgeOptions): Promise<number>;
}
