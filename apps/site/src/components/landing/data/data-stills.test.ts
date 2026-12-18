// @vitest-environment node
import { Window } from 'happy-dom';
import { expect, it } from 'vitest';
import { chartMeasure } from '../../../lib/studio-export';
import { endDataProject } from './data-state';
import { dataStills } from './data-stills';

it('the build fits the same four labels and overflow count as the 301px live legend', async () => {
  const project = endDataProject();
  const stills = dataStills(project, await chartMeasure(project));
  const compact = stills.find(({ id }) => id === 'compact-phone');
  if (!compact) throw Error('Missing compact phone still.');
  const document = new Window().document;
  document.body.innerHTML = compact.svg;
  expect(
    [...document.querySelectorAll('text')].map((text) =>
      text.querySelectorAll('tspan').length
        ? [...text.querySelectorAll('tspan')].map((line) => line.textContent).join(' / ')
        : text.textContent,
    ),
  ).toEqual([
    'Social Democrats',
    'Conservatives',
    'Greens',
    'Liberals',
    '+2 more',
    'Social Democrats won 112 of / 300 seats, short of / a majority',
    'OpenChart',
  ]);
});
