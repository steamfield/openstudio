/** Shared helpers for the canvas zoom browser tests: the bar chart project, desk and zoom lookups and the wheel event. */

import { newProject } from '@openstudio/core/project';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { preview, type Studio } from '../../test/visualize-step';

export function bars() {
  return newProject({
    mark: 'bar',
    data: dataTable([
      { Region: 'North', Value: 10 },
      { Region: 'South', Value: 20 },
    ]).rows,
    encoding: {
      x: { field: 'Region', type: 'nominal' },
      y: { field: 'Value', type: 'quantitative' },
    },
    chrome: { title: 'Regional values' },
    height: 400,
  });
}

export const deskOf = (studio: Studio) =>
  studio.getByRole('region', { name: 'Chart desk', exact: true });

export const zoom = (studio: Studio) => studio.getByRole('button', { name: /^Zoom, / });

export async function menuLevel(studio: Studio, level: number | 'Fit width') {
  await zoom(studio).click();
  await studio
    .getByRole('menuitem', { name: typeof level === 'number' ? `${level}%` : level, exact: true })
    .click();
}

export async function paperOf(studio: Studio) {
  const paper = await preview(studio).findElement();
  if (!(paper instanceof HTMLElement)) throw new Error('Expected HTML paper');
  return paper;
}

export function wheel(target: Element, deltaY: number, x: number, y: number, deltaMode = 0) {
  return target.dispatchEvent(
    new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      ctrlKey: true,
      deltaY,
      deltaMode,
      clientX: x,
      clientY: y,
    }),
  );
}
