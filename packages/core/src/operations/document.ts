import { validateSpec } from '@opendata-ai/openchart-engine';
import { sameRows } from '../document';
import { type StudioProject, updateSpec } from '../project';
import { checkSource } from '../project-format/parse';
import { isSupported, type SupportedSpec } from '../spec-kind';
import { callInput, defineOperation, readObject, readRows, readString } from './define';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

/**
 * Operations for the document as a whole: its name and its JSON design.
 * The registry imports this list; add an operation here and nowhere else.
 */

const AREA = 'document';
const PREPARED_ROWS_MESSAGE =
  'This JSON changes prepared rows. Choose Import data, then Start a new chart, to replace the source. Appearance-only edits preserve your source and preparation.';

function rename(project: StudioProject, title: string): StudioProject {
  const { spec } = project;
  const current = spec.chrome?.title;
  const displayed =
    typeof current === 'string' ? current : (current?.text ?? 'Untitled visualization');
  if (title === displayed || (title === '' && current === undefined)) return project;
  const next = typeof current === 'object' ? { ...current, text: title } : title;
  return updateSpec(project, { ...spec, chrome: { ...spec.chrome, title: next } });
}

/**
 * The supported spec at `input.spec`, normalized by OpenChart.
 * @throws {OperationInputError} When the spec or its rows are malformed or fail validation.
 */
function readSpec(input: unknown): SupportedSpec {
  const spec = readObject(input, 'spec');
  readRows(input, ['spec', 'data']);
  const { normalized, errors } = validateSpec(spec);
  if (normalized && isSupported(normalized)) return normalized;
  const reason =
    errors.map(({ message }) => message).join('\n') || 'Choose a chart, map, or table.';
  throw new OperationInputError(`“spec” is invalid. ${reason}`);
}

/**
 * Applies an edited JSON design over the current prepared rows.
 * @throws {OperationRefusedError} When the edit changes the prepared rows.
 * @throws {Error} When the result fails project validation.
 */
function replaceSpec(project: StudioProject, spec: SupportedSpec): StudioProject {
  if (!sameRows(spec.data, project.spec.data))
    throw new OperationRefusedError(PREPARED_ROWS_MESSAGE);
  let next = updateSpec(project, { ...spec, data: project.spec.data });
  if (!sameRows([{ theme: project.spec.theme }], [{ theme: spec.theme }]) && next.theme) {
    const { ref: _ref, ...theme } = next.theme;
    next = { ...next, theme };
  }
  checkSource(next);
  return next;
}

/** Every operation in this area, in the order the registry lists them. */
export const documentOperations = [
  defineOperation({
    name: `${AREA}.rename`,
    callInput: callInput<{ title: string }>(),
    parse: (input) => readString(input, 'title'),
    label: (title) => (title === '' ? 'Clear the title' : `Rename to “${title}”`),
    run: rename,
  }),
  defineOperation({
    name: `${AREA}.replaceSpec`,
    callInput: callInput<{ spec: SupportedSpec }>(),
    parse: readSpec,
    label: () => 'Edit the JSON',
    run: replaceSpec,
  }),
] as const satisfies readonly AnyOperationDef[];
