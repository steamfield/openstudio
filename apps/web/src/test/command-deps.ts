import type { CommandDeps } from '../editor/commands/commands';

/** Supplies a real chart-scoped export session to command tests that do not mount the editor. */
export function commandDeps(deps: Omit<CommandDeps, 'chartExports'>): CommandDeps {
  return { ...deps, chartExports: { urls: new Set(), signal: new AbortController().signal } };
}
