/**
 * The project a docs walkthrough's calls make, for the drift check's seed
 * (e2e/support/docs-demos.ts). Pure, like docs-demo-scripts.ts: nothing here
 * imports React, GSAP or Astro, and the seed runs it under Bun.
 */

import { playCalls } from '../demo/state/demo-history';
import { start } from '../docs-demos/get-started/first-chart-project';
import { titleOf } from '../lib/studio-data';
import { demoContext, type OperationCall, type StudioProject } from '../lib/studio-demo';

/**
 * W1's project after `calls`, run in order from its start project, and the title the library shows for it.
 * @throws {DemoScriptError} When an operation refuses.
 */
export function projectAtCalls(calls: readonly OperationCall[]): {
  project: StudioProject;
  title: string;
} {
  const { project } = playCalls(start(), calls, demoContext('drift'));
  return { project, title: titleOf(project) };
}
