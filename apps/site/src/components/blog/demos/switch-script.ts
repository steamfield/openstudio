/**
 * The pointer's beat for a figure with a segmented control: from the first
 * option (the state the server renders), press each of the others in turn,
 * holding on each long enough to read the redrawn chart, then press the first
 * again, so the figure ends where it started and the reader takes over there.
 */
import { click, type DemoStep, settle, wait } from '../../../demo/authoring';

/** How long the pointer rests on each option before moving on. */
export const SWITCH_HOLD_MS = 1600;

/** A rest on the first option before the pointer sets off. */
const LEAD_IN_MS = 1200;

/**
 * The steps that visit every option once and come back to the first.
 * @param labels The options' visible names, first option first. Each is the name of a radio in the figure.
 */
export function switchScript(labels: readonly string[]): readonly DemoStep[] {
  const [first, ...rest] = labels;
  if (first === undefined) return [];
  return [
    wait(LEAD_IN_MS),
    ...rest.flatMap((label) => [
      click({ role: 'radio', name: label }),
      settle(),
      wait(SWITCH_HOLD_MS),
    ]),
    click({ role: 'radio', name: first }),
    settle(),
  ];
}
