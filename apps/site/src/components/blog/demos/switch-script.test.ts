import { expect, it } from 'vitest';
import { describeTarget } from '../../../demo/player/script';
import { switchScript } from './switch-script';

/** The script as a reader would narrate it, one line per press or wait. */
function narrate(labels: string[]): string[] {
  return switchScript(labels).map((step) =>
    step.kind === 'click' ? `press ${describeTarget(step.target)}` : step.kind,
  );
}

it('presses each other option in turn and comes back to the first', () => {
  expect(narrate(['Typical', 'Protanopia', 'Deuteranopia'])).toEqual([
    'wait',
    'press radio "Protanopia"',
    'settle',
    'wait',
    'press radio "Deuteranopia"',
    'settle',
    'wait',
    'press radio "Typical"',
    'settle',
  ]);
});

it('has nothing to play with no options', () => {
  expect(switchScript([])).toEqual([]);
});
