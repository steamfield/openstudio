/**
 * Shared steps for the landing demos' browser tests (refine, annotate,
 * tables): browser preferences answered through `matchMedia`, and a walk
 * through a script that resolves each target the way the player does, at
 * the moment the script reaches it, and acts on it as a reader would.
 */
import { expect, onTestFinished, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { type DemoStep, type DemoTarget, resolveTarget } from '../../shared/demo-pointer';

/** Answers `matchMedia` for `query` as if the browser matched it (or not). */
export function browserMatches(query: string, matches: boolean): void {
  const original = window.matchMedia.bind(window);
  const spy = vi
    .spyOn(window, 'matchMedia')
    .mockImplementation((asked) =>
      original(asked === query ? (matches ? 'all' : 'not all') : asked),
    );
  onTestFinished(() => spy.mockRestore());
}

/** Reduced motion: no player, the island keeps its end state and is the reader's. */
export function preferReducedMotion(): void {
  browserMatches('(prefers-reduced-motion: no-preference)', false);
}

/** Every target a script points at, in order. */
export function targetsOf(steps: readonly DemoStep[]): DemoTarget[] {
  return steps.flatMap((step) => ('target' in step ? [step.target] : []));
}

/** The one element in `root` the target names, once it is there. */
async function resolved(root: HTMLElement, target: DemoTarget): Promise<HTMLElement> {
  await expect
    .poll(() => {
      try {
        resolveTarget(root, target);
        return true;
      } catch (error) {
        return String(error);
      }
    })
    .toBe(true);
  return resolveTarget(root, target);
}

/**
 * Plays `steps` by hand inside `root`: each target is resolved with the
 * player's own `resolveTarget` when the script reaches it, then clicked, or
 * filled and committed with Enter (a move only resolves). Returns each
 * target's element as it was resolved, in script order.
 */
export async function walkScript(
  root: HTMLElement,
  steps: readonly DemoStep[],
): Promise<HTMLElement[]> {
  const elements: HTMLElement[] = [];
  for (const step of steps) {
    if (step.kind === 'move') {
      elements.push(await resolved(root, step.target));
    } else if (step.kind === 'click') {
      const element = await resolved(root, step.target);
      elements.push(element);
      element.click();
    } else if (step.kind === 'type') {
      const element = await resolved(root, step.target);
      elements.push(element);
      await userEvent.fill(element, step.text);
      await userEvent.keyboard('{Enter}');
    }
  }
  return elements;
}
