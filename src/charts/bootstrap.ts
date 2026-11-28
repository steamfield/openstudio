import { newProject, serializeProject } from '../core/project';
import { revenueSpec } from '../patterns';
import { openStore } from '../store/open-store';
import { recordFor } from './chart-record';
import type { LegacyStorage } from './legacy-migration';

/** Indirection for the browser storage, clock and legacy keys used on startup. */
export interface BootstrapDeps {
  openStore?: typeof openStore;
  storage?: LegacyStorage;
  now?(): number;
}

/** Opens the library and provides a sample for the scaffold's legacy editor links. */
export async function bootstrapLibrary(deps: BootstrapDeps = {}) {
  const opened = await (deps.openStore ?? openStore)();
  if ((await opened.store.list()).length === 0) {
    const project = newProject(structuredClone(revenueSpec));
    const body = serializeProject(project);
    await opened.store.put({ meta: recordFor(project, null, deps.now?.() ?? Date.now()), body });
  }
  return opened;
}
