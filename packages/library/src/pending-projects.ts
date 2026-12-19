import type { ProjectStore } from './projects';

async function pending(): Promise<never> {
  throw new Error('not implemented');
}
export const pendingProjects: ProjectStore = {
  list: pending,
  create: pending,
  update: pending,
  remove: pending,
  restore: pending,
  move: pending,
};
