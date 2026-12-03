/** The targets a demo script points at, as a section's test lists them. */
import { describe, expect, it } from 'vitest';
import { click, move, settle, type, wait } from '../components/shared/demo-pointer/script';
import { scriptTargets } from './script-targets';

const title = { role: 'textbox', name: 'Title' };
const grouped = { role: 'button', name: 'Grouped column' };

describe('scriptTargets', () => {
  it('lists the targets of the steps that have one, in order, repeats included', () => {
    const steps = [click(grouped), wait(10), type(title, 'x'), settle(), move(grouped)];
    expect(scriptTargets(steps)).toEqual([grouped, title, grouped]);
  });

  it('gives a script of waits and settles no targets', () => {
    expect(scriptTargets([wait(10), settle()])).toEqual([]);
  });
});
