/** Turns the spec a link carries into a new project, through the reader every import uses. */

import { ProjectFormatError } from '../errors';
import { parseProject, type StudioProject, validateProjectSpec } from '../project';
import { isPlainObject } from '../project-format/fields';
import { supportedSpec } from '../spec-kind';
import { startedInTheme } from '../theme/chart-theme';
import type { StartingTheme } from '../theme/types';
import { ChartLinkError } from './errors';
import { withLinkedYears } from './linked-years';

/** @throws {ChartLinkError} `json` for anything but a JSON object. */
function jsonObject(text: string): Record<string, unknown> {
  const refusal = 'This link does not hold a chart in JSON.';
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (cause) {
    throw new ChartLinkError('json', refusal, { cause });
  }
  if (!isPlainObject(value)) throw new ChartLinkError('json', refusal);
  return value;
}

/** Whether `value` is a Studio project, or a drawing nested in an OpenData chart result. */
function isWrappedChart(value: Record<string, unknown>): boolean {
  if (value.format === 'openchart-studio') return true;
  const isDrawing = 'mark' in value || 'type' in value || 'layer' in value;
  return !isDrawing && isPlainObject(value.spec);
}

/**
 * Opens a single spec in its own theme, or the supplied starting theme when it has none.
 * @throws {ChartLinkError} `json` when the text is not a JSON object.
 * @throws {ProjectFormatError} When the JSON is a project or a chart result, a kind of graphic
 *   Studio does not edit, or an invalid spec.
 * @throws {ImportRefusedError} When the spec passes an import limit.
 */
export function linkedChart(text: string, theme?: StartingTheme): StudioProject {
  const specText = text.replace(/^\ufeff/, '');
  const value = jsonObject(specText);
  if (isWrappedChart(value))
    throw new ProjectFormatError(
      'Links hold a single OpenChart spec. Import this file from New chart instead.',
    );
  try {
    const project = withLinkedYears(parseProject(specText));
    return theme && project.spec.theme === undefined ? startedInTheme(project, theme) : project;
  } catch (cause) {
    const validation = validateProjectSpec(value);
    if (validation.valid && !supportedSpec(validation))
      throw new ProjectFormatError(
        'Studio edits single charts, tables and maps. This link holds a different kind of OpenChart graphic.',
        { cause },
      );
    throw cause;
  }
}
