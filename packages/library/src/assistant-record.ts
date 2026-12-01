import type { Transcript } from '@openstudio/core/assistant/transcript';

/**
 * A chart's assistant state, stored beside the chart record but never in its body,
 * listings, backups, bundles or embeds (RFC 19).
 */
export interface AssistantRecord {
  /** The chart's "Send rows for this chart" switch. */
  sendRows: boolean;
  /** The conversation shown in the assistant panel. */
  transcript: Transcript;
}

/**
 * Reads a stored assistant record, settling a reply saved mid-run as stopped.
 * @throws {ProjectFormatError} When a field is missing or malformed, naming the field.
 */
export function parseAssistantRecord(_value: unknown): AssistantRecord {
  throw new Error('not implemented');
}
