/**
 * Gives a table with no row identity one, the way an import gives every row one, for a chart
 * that needs stable row ids (a symbol map placed by coordinates). Visible chart keys are data.
 */
import { REGION_KEY_FIELD } from '../geography/types';
import { IDENTITY_KEY } from '../import/table';
import { lockedIdentityField, prepareProject, type StudioProject } from '../project';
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
 * an id from `context` under a free `_rowId` name, used for row addressing. Keeps a visible
 * source key for chart joins and recipes, so adding rows does not change the authored key.
 */
export function withRowIdentity(project: StudioProject, context: OperationContext): StudioProject {
  if (lockedIdentityField(project) !== undefined) return project;
  const key = project.sourceKey;
  const name = freeIdentityName(project);
  const source = project.source.map((row) => ({ [name]: context.newId(), ...row }));
  const sourceFields = {
    ...project.sourceFields,
    [name]: { type: 'text', role: 'identity' } as const,
  };
  // Keep the chart's authored key separate from row addressing. Region id is prepared from a
  // match, can repeat and is never a source identity, so it cannot be kept as the source key.
  const sourceKey = key !== REGION_KEY_FIELD ? (key ?? name) : name;
  return prepareProject({ ...project, source, sourceKey, sourceFields }, project.recipe);
}
