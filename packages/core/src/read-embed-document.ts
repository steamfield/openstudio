/** Parses the reader's inline document without loading authoring or publication code. */

import { validateSequence } from '@opendata-ai/openchart-engine';
import type { EmbedDocument } from './embed-document';
import { isPlainObject } from './project-format/fields';
import { validateProjectSpec } from './project-format/validate-spec';
import { supportedSpec } from './spec-kind';

/**
 * Parses an embed document from the page's inline JSON.
 * @throws {Error} When the JSON is malformed, the format is wrong or the version is newer.
 */
export function readEmbedDocument(json: string): EmbedDocument {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch (cause) {
    throw new Error('Malformed embed JSON.', { cause });
  }
  if (!isPlainObject(value) || value.format !== 'openstudio-embed') {
    const received = isPlainObject(value) ? value.format : value;
    throw new Error(
      `Wrong embed format: expected "openstudio-embed", received ${JSON.stringify(received) ?? 'undefined'}.`,
    );
  }
  if (value.version !== 1) throw new Error(`Unsupported embed version: ${value.version}.`);
  const sequence = value.sequence === undefined ? undefined : validateSequence(value.sequence);
  if (sequence && !sequence.ok)
    throw new Error(`Invalid embed sequence. ${sequence.diagnostics[0].message}`);
  const result = validateProjectSpec(value.spec);
  const { errors } = result;
  if (errors[0]) throw new Error(`Invalid embed spec at "${errors[0].path}": ${errors[0].message}`);
  const spec = supportedSpec(result);
  if (!spec) throw new Error('Invalid embed spec: expected a chart, table or map.');
  if (typeof value.runtime !== 'string')
    throw new Error('Invalid embed field "runtime": expected a string.');
  if (typeof value.title !== 'string')
    throw new Error('Invalid embed field "title": expected a string.');
  if (typeof value.alt !== 'string')
    throw new Error('Invalid embed field "alt": expected a string.');
  if (value.darkMode !== 'off' && value.darkMode !== 'auto' && value.darkMode !== 'force')
    throw new Error('Invalid embed field "darkMode": expected "off", "auto" or "force".');
  if (typeof value.width !== 'number' || !Number.isFinite(value.width) || value.width <= 0)
    throw new Error('Invalid embed field "width": expected a finite positive number.');
  if (typeof value.getTheData !== 'boolean')
    throw new Error('Invalid embed field "getTheData": expected a boolean.');
  return {
    format: value.format,
    version: value.version,
    runtime: value.runtime,
    title: value.title,
    alt: value.alt,
    spec,
    ...(sequence ? { sequence: sequence.value } : {}),
    darkMode: value.darkMode,
    width: value.width,
    getTheData: value.getTheData,
  };
}
