import { type StudioProject, updateSpec } from '../project';
import { defineOperation, readString } from './define';
import type { AnyOperationDef } from './types';

/**
 * Operations for the document as a whole: its name.
 * The registry imports this list; add an operation here and nowhere else.
 */

const AREA = 'document';

function rename(project: StudioProject, title: string): StudioProject {
  const { spec } = project;
  const current = spec.chrome?.title;
  const displayed =
    typeof current === 'string' ? current : (current?.text ?? 'Untitled visualization');
  if (title === displayed || (title === '' && current === undefined)) return project;
  const next = typeof current === 'object' ? { ...current, text: title } : title;
  return updateSpec(project, { ...spec, chrome: { ...spec.chrome, title: next } });
}

/** Every operation in this area, in the order the registry lists them. */
export const documentOperations: readonly AnyOperationDef[] = [
  defineOperation({
    name: `${AREA}.rename`,
    parse: (input) => readString(input, 'title'),
    label: (title) => `Rename to “${title}”`,
    run: rename,
  }),
];
