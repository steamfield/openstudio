/**
 * Test helper for the landing demos' scripts: the targets a script points
 * at, so a section's test can check each one resolves in its island with
 * `resolveTarget` (and finds the element a role query finds).
 */
import type { DemoStep, DemoTarget } from '../components/shared/demo-pointer/script';

/** Every target the script points at, in step order, repeats included. */
export function scriptTargets(steps: readonly DemoStep[]): DemoTarget[] {
  return steps.flatMap((step) => ('target' in step ? [step.target] : []));
}
