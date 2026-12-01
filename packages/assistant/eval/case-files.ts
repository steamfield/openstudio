/** Loads model case files for the evaluation command. */
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { messageOf } from '@openstudio/core/errors';
import { parseModelCase } from '@openstudio/core/evaluation/model-case';

const modelCases = fileURLToPath(
  new URL('../../core/src/evaluation/model-cases/', import.meta.url),
);

/** Loads and validates case files in sorted filename order.
 * @throws {Error} When a matched file cannot be read or parsed.
 */
export function loadModelCases(pattern = '*.json') {
  return globSync(path.resolve(modelCases, pattern))
    .sort()
    .map((file) => {
      try {
        return parseModelCase(JSON.parse(readFileSync(file, 'utf8')));
      } catch (cause) {
        throw new Error(`${file}: ${messageOf(cause)}`, { cause });
      }
    });
}
