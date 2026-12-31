/** Persists private assistant state for one chart and member without file sidecars. */
import {
  type AssistantRecord,
  AssistantRecordError,
  parseAssistantRecord,
  unreadableAssistant,
} from '@openstudio/library/assistant-record';
import type { SqlDatabase } from '../db/sqlite';
import type { Logger } from '../logging';

/** Reads and validates private state, logging unreadable records without their contents.
 * @throws {AssistantRecordError} When the stored record can't be read.
 * @throws Database errors when the row cannot be read.
 */
export function readAssistant(
  db: SqlDatabase,
  logger: Logger,
  chartId: string,
  memberId: string,
): AssistantRecord | null {
  const row = db
    .prepare<{ record: string }>(
      'SELECT record FROM chart_assistant WHERE chartId = ? AND userId = ?',
    )
    .get(chartId, memberId);
  if (!row) return null;
  try {
    return parseAssistantRecord(JSON.parse(row.record));
  } catch (error) {
    if (!(error instanceof SyntaxError || error instanceof AssistantRecordError)) throw error;
    logger.warn(
      { chartId, memberId, errorClass: error.constructor.name },
      'unreadable chart assistant record',
    );
    throw unreadableAssistant(error);
  }
}

/** Replaces or clears one member's private state.
 * @throws {AssistantRecordError} When the record is malformed.
 * @throws Database errors when the row cannot be written.
 */
export function writeAssistant(
  db: SqlDatabase,
  chartId: string,
  memberId: string,
  record: AssistantRecord | null,
): void {
  if (record === null) {
    db.prepare('DELETE FROM chart_assistant WHERE chartId = ? AND userId = ?').run(
      chartId,
      memberId,
    );
    return;
  }
  const parsed = parseAssistantRecord(record);
  db.prepare(`INSERT INTO chart_assistant (chartId, userId, record) VALUES (?, ?, ?)
    ON CONFLICT(chartId, userId) DO UPDATE SET record = excluded.record`).run(
    chartId,
    memberId,
    JSON.stringify(parsed),
  );
}
