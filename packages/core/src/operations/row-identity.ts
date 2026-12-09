/**
 * Gives a table with no row identity one, the way an import gives every row one, for a chart
 * that must key its rows and has nothing else to key them on (a symbol map placed by coordinates).
 */
import { rowKeyOf } from '../chart-types/build-base';
import { REGION_KEY_FIELD } from '../geography/types';
import { IDENTITY_KEY } from '../import/table';
import { prepareProject, type StudioProject, sourceIdentityField } from '../project';
import { columnInputSpec } from './columns';
import type { OperationContext } from './types';

/** `_rowId`, with an underscore added for as long as a column already takes the name. */
function freeIdentityName(project: StudioProject): string {
  const taken = new Set(project.source.flatMap(Object.keys));
  let name = IDENTITY_KEY;
  while (taken.has(name)) name = `_${name}`;
  return name;
}

/**
 * The project as it is when its rows already have an identity; else with each source row given
 * an id from `context` under a free `_rowId` name, kept as the source's identity and prepared
 * again, so the rows keep their ids through every later edit and save.
 */
export function withRowIdentity(project: StudioProject, context: OperationContext): StudioProject {
  const key = rowKeyOf(columnInputSpec(project));
  // `Region id` keys rows by the place they matched, which two rows can share; it is no identity.
  if (sourceIdentityField(project) !== undefined || (key !== undefined && key !== REGION_KEY_FIELD))
    return project;
  const name = freeIdentityName(project);
  const source = project.source.map((row) => ({ [name]: context.newId(), ...row }));
  const sourceFields = {
    ...project.sourceFields,
    [name]: { type: 'text', role: 'identity' } as const,
  };
  return prepareProject({ ...project, source, sourceKey: name, sourceFields }, project.recipe);
}
