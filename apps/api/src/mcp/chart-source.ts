/** Validates the single source a create_chart call supplies and imports its project. */

import { linkedChart } from '@openstudio/core/chart-link/linked-chart';
import { CHART_TYPE_METADATA } from '@openstudio/core/chart-types/metadata';
import { ImportRefusedError } from '@openstudio/core/errors';
import { RESERVED_HEADINGS } from '@openstudio/core/import/table';
import { isJsonDocument, newChartFromText, tableProject } from '@openstudio/core/new-chart';
import { minimumHeight } from '@openstudio/core/operations/layout';
import { MAX_PROJECT_BYTES, type StudioProject } from '@openstudio/core/project';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { chartOf, tableOf } from '@openstudio/core/spec-kind';
import type { StartingTheme } from '@openstudio/core/theme/types';
import { DATA_SOURCE_MESSAGE, importedFromColumnar, suppliesOneSource } from './columnar';
import { rowsText } from './rows-csv';

/**
 * Imports inline rows through the link reader. Tables get their height only on a type change.
 * @throws {ImportRefusedError} For remote data, reserved keys or an import limit.
 * @throws {ProjectFormatError} For an unsupported graphic or invalid spec.
 */
function specProject(spec: unknown, theme?: StartingTheme, height?: number): StudioProject {
  if (!isPlainObject(spec)) throw new ImportRefusedError('Supply one OpenChart spec as an object.');
  if (isPlainObject(spec.data) && 'url' in spec.data)
    throw new ImportRefusedError('Supply the rows in the spec instead of a data.url.');
  const text = JSON.stringify(spec, (key, value) => {
    if (RESERVED_HEADINGS.has(key))
      throw new ImportRefusedError(
        'Remove reserved keys (__proto__, constructor or prototype) from the spec.',
      );
    return value;
  });
  const project = linkedChart(text, theme);
  if (height === undefined || tableOf(project.spec) || 'height' in project.spec) return project;
  return {
    ...project,
    spec: { ...project.spec, height: Math.max(height, minimumHeight(chartOf(project.spec))) },
  };
}

/**
 * Reads a spec, columnar query result, keyed rows or CSV, preserving JSON documents as supplied.
 * @throws {ImportRefusedError} For conflicting sources, invalid data or an import limit.
 * @throws {ProjectFormatError} For a malformed or unsupported document.
 * @throws {SyntaxError} For invalid JSON supplied as text.
 */
export function createInput(
  input: unknown,
  theme?: StartingTheme,
  height?: number,
): Record<string, unknown> & { project: StudioProject; fromJson: boolean } {
  if (!isPlainObject(input) || !suppliesOneSource(input))
    throw new ImportRefusedError(DATA_SOURCE_MESSAGE);
  if (input.type !== undefined && !CHART_TYPE_METADATA.some(({ id }) => id === input.type))
    throw new ImportRefusedError('Choose a chart type from list_chart_types.');
  if (input.spec !== undefined)
    return { ...input, project: specProject(input.spec, theme, height), fromJson: true };
  if (input.columnar !== undefined)
    return {
      ...input,
      project: tableProject(importedFromColumnar(input.columnar), theme),
      fromJson: false,
    };
  const text = input.csv === undefined ? rowsText(input.rows) : input.csv;
  if (typeof text !== 'string') throw new ImportRefusedError('Supply CSV as text.');
  if (new TextEncoder().encode(text).byteLength > MAX_PROJECT_BYTES)
    throw new ImportRefusedError('Choose a document smaller than 20 MB.');
  return { ...input, project: newChartFromText(text, theme), fromJson: isJsonDocument(text) };
}
