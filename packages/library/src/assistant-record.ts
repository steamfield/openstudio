/** Validates assistant state kept separately from a chart's portable project body. */

import {
  settleTranscript,
  type Transcript,
  type TranscriptEntry,
} from '@openstudio/core/assistant/transcript';
import { ProjectFormatError } from '@openstudio/core/errors';
import type { AcceptedPublicSource } from '@openstudio/core/opendata/accepted-source';
import type { OperationName } from '@openstudio/core/operations/types';
import { isPlainObject, isStringList } from '@openstudio/core/project-format/fields';

/** Most author messages one unfinished request keeps. */
export const CONTINUATION_MESSAGES = 20;
/** Most characters those messages hold together. */
export const CONTINUATION_CHARACTERS = 20_000;

/** The part of a request still to do after its data was accepted. */
export interface AssistantContinuation {
  /** The author's submitted or confirmed messages, oldest first. */
  brief: string[];
  /** Fingerprint of the source the request was accepted for. */
  source: string;
  rows: number;
  columns: number;
}

/** A permission for one member, chart, destination and source snapshot. */
export interface SharingScope {
  version: 1;
  owner: string;
  chart: string;
  destination: string;
  source: string;
  via: 'chart' | 'public';
}

/** A chart's sharing permissions and conversation, excluded from portable project output. */
export interface AssistantRecord {
  /** A positive choice requires its versioned scope. */
  rowChoice?: 'on' | 'off';
  rowScope?: SharingScope;
  imageScope?: SharingScope;
  /** Older clients cannot check a scoped grant. */
  sendRows: boolean;
  /**
   * The chart's separate switch for sending rendered images and SVG to the model. Present only
   * when on (the parser drops false), so records saved before the switch existed read as off.
   * Never holds image bytes.
   */
  sendImages?: boolean;
  /** The OpenData source this member accepted. It stays in their record and is never sent. */
  acceptedPublicSource?: AcceptedPublicSource;
  /** The request to finish after a data change. */
  continuation?: AssistantContinuation;
  /** The tool limits of the latest request, identified without storing its input again. */
  requestMode?: { replyId: string; kind: 'continuation' | 'sizeReview' | 'edit' };
  /** The conversation shown in the assistant panel. */
  transcript: Transcript;
}

/** A malformed assistant field, distinguished from an invalid project on the HTTP wire. */
export class AssistantRecordError extends ProjectFormatError {
  override name = 'AssistantRecordError';
}

/** A record that exists but can't be read, so the author can be told their conversation is missing. */
export function unreadableAssistant(cause: unknown): AssistantRecordError {
  return new AssistantRecordError('The saved conversation could not be read.', { cause });
}

/**
 * The assistant part of a chart read. A record that can't be read is marked rather than thrown,
 * since the chart itself still opens.
 * @throws Whatever `read` throws other than an {@link AssistantRecordError}.
 */
export async function assistantPart(
  read: () => AssistantRecord | null | Promise<AssistantRecord | null>,
): Promise<{ assistant?: AssistantRecord; assistantUnreadable?: true }> {
  try {
    const assistant = await read();
    return assistant === null ? {} : { assistant };
  } catch (error) {
    if (!(error instanceof AssistantRecordError)) throw error;
    return { assistantUnreadable: true };
  }
}

function object(value: unknown, field: string): Record<string, unknown> {
  if (!isPlainObject(value))
    throw new AssistantRecordError(`The assistant "${field}" field must be an object.`);
  return value;
}

function text(value: unknown, field: string): string {
  if (typeof value !== 'string')
    throw new AssistantRecordError(`The assistant "${field}" field must be text.`);
  return value;
}

function optionalText(value: unknown, field: string): string | undefined {
  return value === undefined ? undefined : text(value, field);
}

function change(value: unknown, field: string) {
  const item = object(value, field);
  const label = text(item.label, `${field}.label`);
  const operation = text(item.operation, `${field}.operation`);
  if (!isOperationName(operation))
    throw new AssistantRecordError(
      `The assistant "${field}.operation" field must name an operation.`,
    );
  const ref = optionalText(item.ref, `${field}.ref`);
  const notice = optionalText(item.notice, `${field}.notice`);
  return {
    label,
    operation,
    ...(ref === undefined ? {} : { ref }),
    ...(notice === undefined ? {} : { notice }),
  };
}

function acceptedPublicSource(value: unknown): AcceptedPublicSource | undefined {
  if (!isPlainObject(value)) return;
  const { datasets, retrievedAt, fingerprint } = value;
  if (!isStringList(datasets) || typeof retrievedAt !== 'string' || typeof fingerprint !== 'string')
    return;
  return { datasets: [...datasets], retrievedAt, fingerprint };
}

/** An unreadable continuation is dropped, so it never costs the author the conversation. */
function continuation(value: unknown): AssistantContinuation | undefined {
  if (!isPlainObject(value) || !Array.isArray(value.brief)) return;
  const { source, rows, columns } = value;
  const brief = value.brief.filter(
    (message) => typeof message === 'string' && message.trim().length > 0,
  );
  if (
    brief.length !== value.brief.length ||
    brief.length === 0 ||
    brief.length > CONTINUATION_MESSAGES ||
    brief.join('').length > CONTINUATION_CHARACTERS ||
    typeof source !== 'string' ||
    !source.trim() ||
    !isCount(rows) ||
    !isCount(columns)
  )
    return;
  return { brief, source, rows, columns };
}

function requestMode(value: unknown): AssistantRecord['requestMode'] {
  if (!isPlainObject(value)) return;
  const { replyId, kind } = value;
  if (typeof replyId !== 'string' || !replyId.trim()) return;
  if (kind === 'continuation' || kind === 'sizeReview' || kind === 'edit') return { replyId, kind };
}

function sharingScope(value: unknown): SharingScope | undefined {
  if (!isPlainObject(value)) return;
  const { version, owner, chart, destination, source, via } = value;
  if (
    version !== 1 ||
    (via !== 'chart' && via !== 'public') ||
    typeof owner !== 'string' ||
    !owner.trim() ||
    typeof chart !== 'string' ||
    !chart.trim() ||
    typeof destination !== 'string' ||
    !destination.trim() ||
    typeof source !== 'string' ||
    !source.trim()
  )
    return;
  return { version, owner, chart, destination, source, via };
}

function sharing(record: Record<string, unknown>) {
  const rows = sharingScope(record.rowScope);
  const images = sharingScope(record.imageScope);
  return {
    sendRows:
      record.rowChoice === undefined && record.rowScope === undefined && record.sendRows === true,
    ...(record.rowChoice === 'off' && { rowChoice: 'off' as const }),
    ...(record.rowChoice === 'on' && rows && { rowChoice: 'on' as const, rowScope: rows }),
    ...(record.sendImages === true && { sendImages: true }),
    ...(record.sendImages === true && images?.via === 'chart' && { imageScope: images }),
  };
}

function isCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) >= 0;
}

function isOperationName(value: string): value is OperationName {
  return /^[^.\s]+\.[^.\s]+$/.test(value);
}

function entry(value: unknown, index: number): TranscriptEntry {
  const field = `transcript.entries.${index}`;
  const item = object(value, field);
  const id = text(item.id, `${field}.id`);
  const content = text(item.text, `${field}.text`);
  if (item.role === 'divider') return { role: item.role, id, text: content };
  if (item.role === 'you') {
    const context = optionalText(item.context, `${field}.context`);
    return { role: item.role, id, text: content, ...(context === undefined ? {} : { context }) };
  }
  if (item.role !== 'assistant')
    throw new AssistantRecordError(
      `The assistant "${field}.role" field must be you, assistant or divider.`,
    );
  const status = item.status;
  if (
    status !== 'running' &&
    status !== 'done' &&
    status !== 'stopped' &&
    status !== 'refused' &&
    status !== 'failed' &&
    status !== 'limit' &&
    status !== 'providerError' &&
    status !== 'hostEnded'
  )
    throw new AssistantRecordError(`The assistant "${field}.status" field is not a reply status.`);
  if (!Array.isArray(item.changes))
    throw new AssistantRecordError(`The assistant "${field}.changes" field must be a list.`);
  const changes = Array.from(item.changes, (value, index) =>
    change(value, `${field}.changes.${index}`),
  );
  const error = optionalText(item.error, `${field}.error`);
  const detail = optionalText(item.detail, `${field}.detail`);
  if (item.retryable !== undefined && typeof item.retryable !== 'boolean')
    throw new AssistantRecordError(
      `The assistant "${field}.retryable" field must be true or false.`,
    );
  return {
    role: item.role,
    id,
    text: content,
    status,
    changes,
    ...(error === undefined ? {} : { error }),
    ...(detail === undefined ? {} : { detail }),
    ...(item.retryable === true ? { retryable: true } : {}),
    ...(item.needs === 'rows' && { needs: item.needs }),
    ...((item.reversal === 'undone' ||
      item.reversal === 'redone' ||
      item.reversal === 'partial') && { reversal: item.reversal }),
    ...(item.comparison === 'local' && { comparison: item.comparison }),
  };
}

/**
 * Reads a stored assistant record, settling a reply saved mid-run as stopped. A `sendImages` of
 * false is dropped, so an off switch saves the same as a record from before the switch existed.
 * @throws {AssistantRecordError} When the required record or transcript structure is invalid.
 */
export function parseAssistantRecord(value: unknown): AssistantRecord {
  const record = object(value, 'record');
  if (typeof record.sendRows !== 'boolean')
    throw new AssistantRecordError('The assistant "sendRows" field must be true or false.');
  if (record.sendImages !== undefined && typeof record.sendImages !== 'boolean')
    throw new AssistantRecordError('The assistant "sendImages" field must be true or false.');
  const transcript = object(record.transcript, 'transcript');
  if (!Array.isArray(transcript.entries))
    throw new AssistantRecordError('The assistant "transcript.entries" field must be a list.');
  const mode = requestMode(record.requestMode);
  const accepted = acceptedPublicSource(record.acceptedPublicSource);
  const unfinished = continuation(record.continuation);
  return {
    ...sharing(record),
    ...(mode && { requestMode: mode }),
    ...(accepted && { acceptedPublicSource: accepted }),
    ...(unfinished ? { continuation: unfinished } : {}),
    transcript: settleTranscript({ entries: Array.from(transcript.entries, entry) }),
  };
}
