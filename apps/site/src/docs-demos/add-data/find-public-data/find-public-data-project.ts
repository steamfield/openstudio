/** W4 starts with the empty table the editor creates for a selected dataset. */
import { pendingChart } from '../../../lib/studio-agents';
import type { StudioProject } from '../../../lib/studio-demo';
import { DATASET } from './fixture';
export function start(): StudioProject {
  const project = pendingChart(DATASET.name);
  // pendingChart uses a random identity for its placeholder. Fix it for deterministic seeks.
  if (!project.sourceKey) throw new Error('The pending table has no identity column.');
  const placeholder = { [project.sourceKey]: 'pending-row' };
  return { ...project, source: [placeholder], spec: { ...project.spec, data: [placeholder] } };
}
export const stillAlt = (project: StudioProject | null) =>
  project ? DATASET.name : 'No chart yet';
