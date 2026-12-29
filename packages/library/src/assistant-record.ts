/** Validates assistant state kept separately from a chart's portable project body. */

import {
  settleTranscript,
  type Transcript,
  type TranscriptEntry,
} from '@openstudio/core/assistant/transcript';
import { ProjectFormatError } from '@openstudio/core/errors';
import type { AcceptedPublicSource } from '@openstudio/core/opendata/accepted-source';
import type { OperationName } from '@openstudio/core/operations/types';
import { isPlainObject } from '@openstudio/core/project-format/fields';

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
  /** The conversation shown in the assistant panel. */
  transcript: Transcript;
}

/** A malformed assistant field, distinguished from an invalid project on the HTTP wire. */
export class AssistantRecordError extends ProjectFormatError {
  override name = 'AssistantRecordError';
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
  return { label, operation, ...(ref === undefined ? {} : { ref }) };
}

function acceptedPublicSource(value: unknown): AcceptedPublicSource {
  const field = 'acceptedPublicSource';
  const item = object(value, field);
  if (!Array.isArray(item.datasets))
    throw new AssistantRecordError(`The assistant "${field}.datasets" field must be a list.`);
  return {
    datasets: Array.from(item.datasets, (dataset, index) =>
      text(dataset, `${field}.datasets.${index}`),
    ),
    retrievedAt: text(item.retrievedAt, `${field}.retrievedAt`),
    fingerprint: text(item.fingerprint, `${field}.fingerprint`),
  };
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
  if (item.needs !== undefined && item.needs !== 'rows')
    throw new AssistantRecordError(`The assistant "${field}.needs" field must be rows.`);
  if (item.comparison !== undefined && item.comparison !== 'local')
    throw new AssistantRecordError(`The assistant "${field}.comparison" field must be local.`);
  return {
    role: item.role,
    id,
    text: content,
    status,
    changes,
    ...(error === undefined ? {} : { error }),
    ...(detail === undefined ? {} : { detail }),
    ...(item.retryable === true ? { retryable: true } : {}),
    ...(item.needs === undefined ? {} : { needs: item.needs }),
    ...(item.comparison === undefined ? {} : { comparison: item.comparison }),
  };
}

/**
 * Reads a stored assistant record, settling a reply saved mid-run as stopped. A `sendImages` of
 * false is dropped, so an off switch saves the same as a record from before the switch existed.
 * @throws {AssistantRecordError} When a field is missing or malformed, naming the field.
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
  const unfinished = continuation(record.continuation);
  return {
    ...sharing(record),
    ...(record.acceptedPublicSource === undefined
      ? {}
      : { acceptedPublicSource: acceptedPublicSource(record.acceptedPublicSource) }),
    ...(unfinished ? { continuation: unfinished } : {}),
    transcript: settleTranscript({ entries: Array.from(transcript.entries, entry) }),
  };
}
