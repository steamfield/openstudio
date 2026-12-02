import type { CallToolResult } from '@modelcontextprotocol/server';
import { callRef } from '@openstudio/core/assistant/call-ref';
import { assistantTools } from '@openstudio/core/assistant/tools';
import type { ChartRef } from '@openstudio/core/chart-ref';
import { importDelimited, MAX_IMPORT_BYTES } from '@openstudio/core/document';
import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { applyOperation } from '@openstudio/core/operations/apply';
import {
  readBoolean,
  readNumber,
  readObject,
  readOptional,
  readRows,
  readString,
} from '@openstudio/core/operations/define';
import {
  type OperationCall,
  type OperationContext,
  OperationInputError,
  type OperationResult,
} from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { StaleWriteError } from '@openstudio/library/errors';
import { readLiveChart, resolveChartId, saveChart } from './chart-target';
import { operationFailure, writeResult } from './results';
import type { ToolContext } from './run';

interface AppliedChange {
  operation: OperationCall['name'];
  label: string;
  ref?: ChartRef;
  notice?: string;
}

type AppliedBatch =
  | { ok: true; project: StudioProject; changes: AppliedChange[] }
  | {
      ok: false;
      failure: Extract<OperationResult, { ok: false }>;
      call: { index: number; name: string };
    };

type SavedBatch =
  | (Extract<AppliedBatch, { ok: true }> & { revision: number })
  | Extract<AppliedBatch, { ok: false }>;

function applyCalls(
  project: StudioProject,
  calls: readonly OperationCall[],
  context: OperationContext,
): AppliedBatch {
  const changes: AppliedChange[] = [];
  for (const [index, call] of calls.entries()) {
    const applied = applyOperation(project, call, context);
    if (!applied.ok) return { ok: false, failure: applied, call: { index, name: call.name } };
    project = applied.project;
    const ref = callRef(call, project);
    changes.push({
      operation: call.name,
      label: applied.label,
      ...(ref ? { ref } : {}),
      ...(applied.notice !== undefined ? { notice: applied.notice } : {}),
    });
  }
  return { ok: true, project, changes };
}

/** Apply every call to the current chart; a race re-reads and reapplies once. */
export async function applyAndSave(
  context: ToolContext,
  id: string,
  calls: readonly OperationCall[],
  options: { revision?: number } = {},
): Promise<SavedBatch> {
  const operationContext: OperationContext = {
    now: () => context.now(),
    newId: () => context.newId(),
  };
  for (let attempt = 0; ; attempt++) {
    const current = await readLiveChart(context, id);
    if (options.revision !== undefined && options.revision !== current.revision)
      throw new StaleWriteError('This chart was changed in another tab.', current.record.meta);
    const applied = applyCalls(current.project, calls, operationContext);
    if (!applied.ok) return applied;
    try {
      const saved = await saveChart(context, id, applied.project, {
        expectedRevision: current.revision,
      });
      return { ...applied, revision: saved.revision };
    } catch (error) {
      if (!(error instanceof StaleWriteError) || attempt > 0) throw error;
    }
  }
}

function writeOptions(input: unknown) {
  const revision = readOptional(input, 'revision', readNumber);
  if (revision !== undefined && (!Number.isSafeInteger(revision) || revision < 1))
    throw new OperationInputError('“revision” must be a positive safe integer.');
  return { revision, image: readOptional(input, 'image', readBoolean) };
}

function savedResult(
  context: ToolContext,
  id: string,
  saved: Extract<SavedBatch, { ok: true }>,
  image?: boolean,
): CallToolResult {
  return writeResult(context, {
    id,
    revision: saved.revision,
    project: saved.project,
    labels: saved.changes.map((change) => change.label),
    notes: saved.changes.flatMap((change) => (change.notice === undefined ? [] : [change.notice])),
    image,
  });
}

/** Only the opt-in assistant operation set can be called through change_chart. */
export async function change_chart(input: unknown, context: ToolContext): Promise<CallToolResult> {
  try {
    const value = readObject(input, []);
    const options = writeOptions(value);
    if (!Array.isArray(value.operations) || value.operations.length === 0)
      throw new OperationInputError('“operations” must be a nonempty array of calls.');
    const tools = assistantTools();
    const calls: OperationCall[] = [];
    for (const item of value.operations) {
      const name = readString(item, 'name');
      const tool = tools.find((tool) => tool.operation === name);
      if (!tool)
        return operationFailure(
          {
            ok: false,
            reason: 'refused',
            message: `Operation “${name}” is not available to the assistant.`,
          },
          context.logger,
        );
      calls.push({ name: tool.operation, input: readObject(item, 'input') });
    }
    const id = resolveChartId({ id: readOptional(value, 'id', readString) }, context);
    const saved = await applyAndSave(context, id, calls, options);
    return saved.ok
      ? savedResult(context, id, saved, options.image)
      : operationFailure(saved.failure, context.logger, saved.call);
  } catch (error) {
    if (!(error instanceof OperationInputError)) throw error;
    return operationFailure({ ok: false, reason: 'input', message: error.message }, context.logger);
  }
}

function checkCsvBytes(bytes: number): void {
  if (bytes > MAX_IMPORT_BYTES)
    throw new ImportRefusedError(
      'Replacement rows expand beyond the 5 MB import limit. Use fewer columns or rows.',
    );
}

function quotedCell(value: unknown, budget: { bytes: number }): string {
  if (
    value !== undefined &&
    value !== null &&
    typeof value !== 'string' &&
    typeof value !== 'number' &&
    typeof value !== 'boolean'
  )
    throw new OperationInputError('“rows” cells must be text, numbers, booleans or null.');
  const text = String(value ?? '');
  if (text === '') return '';
  // The importer also sniffs tabs and semicolons as delimiters in headings.
  const quoted = /[",;\t\r\n]/.test(text);
  budget.bytes += new Blob([text]).size + (quoted ? 2 : 0);
  for (let index = text.indexOf('"'); index !== -1; index = text.indexOf('"', index + 1))
    budget.bytes++;
  checkCsvBytes(budget.bytes);
  return quoted ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Bound sparse-row expansion before allocating the rectangular CSV. */
function rowsText(input: unknown): string {
  const rows = readRows(input, 'rows');
  const columns = [...new Set(rows.flatMap(Object.keys))];
  const budget = {
    bytes: (rows.length + 1) * Math.max(0, columns.length - 1) + rows.length,
  };
  checkCsvBytes(budget.bytes);
  const quote = (value: unknown) => quotedCell(value, budget);
  return [
    columns.map(quote).join(','),
    ...rows.map((row) =>
      columns.map((key) => quote(Object.hasOwn(row, key) ? row[key] : undefined)).join(','),
    ),
  ].join('\n');
}

/** Source replacement is intentionally separate from the assistant's exposed calls. */
export async function replace_data(input: unknown, context: ToolContext): Promise<CallToolResult> {
  try {
    const value = readObject(input, []);
    const options = writeOptions(value);
    const id = resolveChartId({ id: readOptional(value, 'id', readString) }, context);
    if ((value.csv === undefined) === (value.rows === undefined))
      throw new OperationInputError('Supply exactly one of csv or rows.');
    const text = value.csv === undefined ? rowsText(value) : readString(value, 'csv');
    const imported = importDelimited(text);
    const explicit = readOptional(value, 'mapping', readObject) ?? {};
    const mapping = Object.fromEntries([
      ...Object.keys(imported.fields).map((field) => [field, field]),
      ...Object.keys(explicit).map((field) => [field, readString(explicit, field)]),
    ]);
    const missing = Object.keys(explicit).filter(
      (field) => !Object.hasOwn(imported.fields, mapping[field]),
    );
    if (missing.length)
      throw new ProjectFormatError(`Map the replacement fields: ${missing.join(', ')}.`);
    const saved = await applyAndSave(
      context,
      id,
      [{ name: 'data.replaceData', input: { imported, mapping } }],
      options,
    );
    return saved.ok
      ? savedResult(context, id, saved, options.image)
      : operationFailure(saved.failure, context.logger);
  } catch (error) {
    if (!(error instanceof OperationInputError)) throw error;
    return operationFailure({ ok: false, reason: 'input', message: error.message }, context.logger);
  }
}
