/**
 * Reading a version 1 envelope as it was saved: its spec, source, metadata and
 * preparation, with the prepared rows rebuilt, ready for migration.
 */

import type { DataRow, FieldMetadata, TableSpec } from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import { MAX_IMPORT_ROWS } from '../document';
import { ImportRefusedError, ProjectFormatError } from '../errors';
import { checkedPreparedSpec } from '../prepare-spec';
import { type Preparation, stepsFromPreparation } from '../recipe/legacy';
import type { SummaryOp } from '../recipe/types';
import { isSupported, type SupportedSpec } from '../spec-kind';
import { isPlainObject, isPlainObjectList, isStringList } from './fields';
import { newProject } from './new-project';
import { readSavedSpec } from './validate-spec';

/** The former envelope, read only to upgrade it to version 2. */
export interface StudioProjectV1 {
  format: 'openchart-studio';
  version: 1;
  spec: SupportedSpec;
  source: DataRow[];
  sourceKey?: string;
  sourceColumns?: TableSpec['columns'];
  sourceFields?: Record<string, FieldMetadata>;
  preparation: Preparation;
}

const SUMMARY_OPS: readonly SummaryOp[] = ['sum', 'mean', 'min', 'max', 'count'];

/**
 * Reads the filter and summary fields of a version 1 envelope.
 * @throws ProjectFormatError when the saved preparation, filter or summary has the wrong shape.
 */
function readPreparation(value: unknown): Preparation {
  if (!isPlainObject(value)) throw new ProjectFormatError('The project preparation is invalid.');
  const preparation: Preparation = {};
  const { filter, summary } = value;
  if (filter) {
    if (
      !isPlainObject(filter) ||
      typeof filter.field !== 'string' ||
      typeof filter.value !== 'string'
    )
      throw new ProjectFormatError('The saved filter is invalid.');
    preparation.filter = { field: filter.field, value: filter.value };
  }
  if (summary) {
    const op = isPlainObject(summary) && SUMMARY_OPS.find((op) => op === summary.op);
    if (
      !op ||
      !isPlainObject(summary) ||
      !isStringList(summary.groupby) ||
      !summary.groupby.length ||
      typeof summary.field !== 'string'
    )
      throw new ProjectFormatError('The saved summary is invalid.');
    preparation.summary = { field: summary.field, groupby: summary.groupby, op };
  }
  return preparation;
}

/**
 * Reads a version 1 envelope and reconstructs its prepared rows before migration.
 * @throws ProjectFormatError when the envelope, spec, source, metadata or preparation is invalid.
 * @throws TypeError when preparation needs to convert a cell to text and cannot.
 */
export function parseV1Project(value: unknown): StudioProjectV1 {
  if (!isPlainObject(value) || value.format !== 'openchart-studio' || value.version !== 1)
    throw new ProjectFormatError('This Studio project version is not supported.');
  const result = readSavedSpec(value.spec, 'project').validation;
  if (!result.valid || !result.normalized || !isSupported(result.normalized))
    throw new ProjectFormatError(
      result.errors.map((error) => error.message).join('\n') ||
        'Choose a valid chart, map, or table document.',
    );
  if (result.normalized.data.length > MAX_IMPORT_ROWS)
    throw new ImportRefusedError('Studio accepts up to 20,000 rows.');
  const { source, sourceKey, sourceColumns, sourceFields } = value;
  if (!isPlainObjectList(source) || source.length > MAX_IMPORT_ROWS)
    throw new ProjectFormatError('The project source data is invalid.');
  if (sourceKey !== undefined && typeof sourceKey !== 'string')
    throw new ProjectFormatError('The source identity field is invalid.');
  const preparation = readPreparation(value.preparation);
  const sourceSpec = validateSpec({
    type: 'table',
    data: source,
    fields: sourceFields,
    columns: sourceColumns ?? [],
  });
  if (
    !sourceSpec.valid ||
    !sourceSpec.normalized ||
    !('type' in sourceSpec.normalized) ||
    sourceSpec.normalized.type !== 'table'
  )
    throw new ProjectFormatError('The project field metadata is invalid.');
  const sourceMetadata = {
    source,
    sourceKey,
    sourceFields: sourceSpec.normalized.fields,
    sourceColumns: sourceColumns == null ? undefined : sourceSpec.normalized.columns,
  };
  const project = { ...newProject(result.normalized), ...sourceMetadata };
  return {
    format: 'openchart-studio',
    version: 1,
    ...sourceMetadata,
    preparation,
    spec: checkedPreparedSpec(project, stepsFromPreparation(preparation)),
  };
}
