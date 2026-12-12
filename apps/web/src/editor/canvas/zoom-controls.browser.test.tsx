/** Exercises zoom controls: Fit width, the menu and buttons, shortcuts, wheel and trackpad steps, Space pan and resetting on open. */

import { newProject } from '@openstudio/core/project';
import { expect, test } from 'vitest';
import { goToStep } from '../../test/data-step';
import { annotatedProject } from '../../test/fixtures/annotate-projects';
import { emulateReducedMotion } from '../../test/reduced-motion';
import { typeNumber } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';
import { preview, readDocument } from '../../test/visualize-step';
import { bars, deskOf, menuLevel, paperOf, wheel, zoom } from './zoom.test-support';

test('Fit width follows Desktop and the desk width, ignores height and a hidden desk', async () => {
  const studio = await renderStudio({ project: bars() });
  await expect.element(zoom(studio)).toHaveTextContent('100%');
  await studio
    .getByRole('radiogroup', { name: 'Preview width' })
    .getByText('Desktop', { exact: true })
    .click();
  await expect.element(zoom(studio)).toHaveTextContent('67%');
  const paper = await paperOf(studio);
  const desk = await deskOf(studio).findElement();
  await expect
    .poll(() => [
      paper.offsetWidth,
      Math.round(paper.getBoundingClientRect().width),
      desk.scrollWidth <= desk.clientWidth,
    ])
    .toEqual([1280, Math.round(1280 * 0.67), true]);
  await typeNumber(studio, 'Chart height in pixels', '2000');
  await expect.element(zoom(studio)).toHaveTextContent('67%');
  await goToStep(studio, 'Data');
  await goToStep(studio, 'Visualize');
  await expect.element(zoom(studio)).toHaveTextContent('67%');
  await studio.getByRole('button', { name: 'Inspector', exact: true }).click();
  await expect.element(zoom(studio)).toHaveTextContent('75%');
  await menuLevel(studio, 50);
  await typeNumber(studio, 'Width in pixels', '500');
  await expect.element(zoom(studio)).toHaveTextContent('50%');
  await menuLevel(studio, 'Fit width');
  await expect.element(zoom(studio)).toHaveTextContent('100%');
});

test('the zoom menu and buttons traverse every step, clamp and leave the document unchanged', async () => {
  const studio = await renderStudio({ project: bars() });
  const before = await readDocument(studio);
  await zoom(studio).click();
  expect(
    studio
      .getByRole('menuitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['Fit width', '50%', '100%', '200%']);
  await studio.getByRole('menuitem', { name: '200%', exact: true }).click();
  await expect.element(studio.getByRole('button', { name: 'Zoom in', exact: true })).toBeDisabled();
  for (const level of [150, 125, 100, 75, 67, 50, 33, 25]) {
    await studio.getByRole('button', { name: 'Zoom out', exact: true }).click();
    await expect.element(zoom(studio)).toHaveTextContent(`${level}%`);
  }
  await expect
    .element(studio.getByRole('button', { name: 'Zoom out', exact: true }))
    .toBeDisabled();
  for (const level of [33, 50, 67, 75, 100, 125, 150, 200]) {
    await studio.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await expect.element(zoom(studio)).toHaveTextContent(`${level}%`);
  }
  await menuLevel(studio, 50);
  await menuLevel(studio, 100);
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('zoom shortcuts belong only to desk focus or its pointer, including no-ops at the ends', async () => {
  const studio = await renderStudio({ project: bars() });
  await menuLevel(studio, 50);
  const width = studio.getByRole('textbox', { name: 'Width in pixels', exact: true });
  await width.click();
  await studio.userEvent.hover(width);
  await studio.userEvent.keyboard('{Control>}0{/Control}');
  await expect.element(zoom(studio)).toHaveTextContent('50%');
  await studio.userEvent.hover(deskOf(studio), { position: { x: 10, y: 10 } });
  await studio.userEvent.keyboard('{Control>}0{/Control}');
  await expect.element(zoom(studio)).toHaveTextContent('100%');
  await studio.userEvent.keyboard('{Meta>}-{/Meta}');
  await expect.element(zoom(studio)).toHaveTextContent('75%');
  const desk = await deskOf(studio).findElement();
  if (!(desk instanceof HTMLElement)) throw new Error('Expected desk');
  desk.focus();
  await studio.userEvent.hover(width);
  await studio.userEvent.keyboard('{Control>}={/Control}');
  await expect.element(zoom(studio)).toHaveTextContent('100%');
  await menuLevel(studio, 200);
  await studio.userEvent.hover(deskOf(studio), { position: { x: 10, y: 10 } });
  await studio.userEvent.keyboard('{Control>}={/Control}');
  await expect.element(zoom(studio)).toHaveTextContent('200%');
  // The floating zoom control is part of the desk even though it does not scroll.
  await studio.userEvent.hover(width);
  await studio.userEvent.keyboard('{Control>}0{/Control}');
  await expect.element(zoom(studio)).toHaveTextContent('100%');
});

test('wheel zoom preserves the pointer anchor, clamps huge deltas and Space drag pans the desk', async () => {
  const studio = await renderStudio({ project: bars() });
  await typeNumber(studio, 'Width in pixels', '1280');
  await typeNumber(studio, 'Chart height in pixels', '1000');
  await menuLevel(studio, 100);
  const paper = await paperOf(studio);
  const desk = await deskOf(studio).findElement();
  const rect = paper.getBoundingClientRect();
  const point = { x: rect.left + 400, y: rect.top + 200 };
  expect(wheel(paper, -100, point.x, point.y)).toBe(false);
  await expect.element(zoom(studio)).toHaveTextContent('125%');
  await expect
    .poll(() => [
      Math.round(paper.getBoundingClientRect().left + 400 * 1.25),
      Math.round(paper.getBoundingClientRect().top + 200 * 1.25),
    ])
    .toEqual([Math.round(point.x), Math.round(point.y)]);
  wheel(paper, -1000000, point.x, point.y);
  await expect.element(zoom(studio)).toHaveTextContent('200%');
  desk.scrollLeft = 0;
  desk.scrollTop = 0;
  const left = desk.scrollLeft;
  const top = desk.scrollTop;
  if (!(desk instanceof HTMLElement)) throw new Error('Expected desk');
  desk.focus();
  await studio.userEvent.hover(deskOf(studio), { position: { x: 8, y: 8 } });
  await studio.userEvent.keyboard('[Space>]');
  const background = desk.getBoundingClientRect();
  await studio.userEvent.pointer([
    { target: deskOf(studio), coords: { x: 8, y: 8 }, keys: '[MouseLeft>]' },
    { coords: { x: background.left + 3, y: background.top + 3 } },
    { keys: '[/MouseLeft]' },
  ]);
  await studio.userEvent.keyboard('[/Space]');
  await expect.poll(() => [desk.scrollLeft, desk.scrollTop]).toEqual([left + 5, top + 5]);
  wheel(paper, 1000000, point.x, point.y);
  await expect.element(zoom(studio)).toHaveTextContent('25%');
  await studio.userEvent.hover(deskOf(studio), { position: { x: 8, y: 8 } });
  await studio.userEvent.keyboard('{Control>}-{/Control}');
  await expect.element(zoom(studio)).toHaveTextContent('25%');
});

test('small trackpad deltas accumulate before stepping the zoom', async () => {
  const studio = await renderStudio({ project: bars() });
  await menuLevel(studio, 100);
  const paper = await paperOf(studio);
  const rect = paper.getBoundingClientRect();
  const point = { x: rect.left + 200, y: rect.top + 100 };
  for (let i = 0; i < 24; i++) {
    // Deliver trackpad input on successive frames rather than one React batch.
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => {
        wheel(paper, -2, point.x, point.y);
        resolve();
      }),
    );
    await expect.element(zoom(studio)).toHaveTextContent('100%');
  }
  await expect.element(zoom(studio)).toHaveTextContent('100%');
  wheel(paper, -2, point.x, point.y);
  await expect.element(zoom(studio)).toHaveTextContent('125%');
});

test('a mouse notch reported in lines steps the zoom at once', async () => {
  const studio = await renderStudio({ project: bars() });
  await menuLevel(studio, 100);
  const paper = await paperOf(studio);
  const rect = paper.getBoundingClientRect();
  // Firefox reports a notch as 3 lines; 48 pixels alone would not reach a pinch step.
  wheel(paper, -3, rect.left + 200, rect.top + 100, WheelEvent.DOM_DELTA_LINE);
  await expect.element(zoom(studio)).toHaveTextContent('125%');
});

test('Space drag starting on a bar pans without selecting or editing the chart', async () => {
  // The bar's entrance changes where it takes the pointer; drawn still, the press lands the same
  // way on every run.
  await emulateReducedMotion();
  const studio = await renderStudio({ project: bars() });
  await menuLevel(studio, 200);
  const desk = await deskOf(studio).findElement();
  if (!(desk instanceof HTMLElement)) throw new Error('Expected desk');
  desk.focus();
  const bar = preview(studio).getByLabelText('North: 10', { exact: true });
  // The bar runs from 0 to 10, so its center sits on the gridline at 5, which is drawn over the
  // bar and takes the pointer. A quarter of the way down (7.5) is on the bar between gridlines;
  // at the center, the hover retries with a forced scroll to the end, leaving no room to pan.
  const size = (await bar.findElement()).getBoundingClientRect();
  const offset = { x: size.width / 2, y: size.height / 4 };
  await studio.userEvent.hover(bar, { position: offset });
  const rect = bar.element().getBoundingClientRect();
  const point = { x: rect.left + offset.x, y: rect.top + offset.y };
  const before = [desk.scrollLeft, desk.scrollTop];
  await studio.userEvent.keyboard('[Space>]');
  await expect
    .poll(() => getComputedStyle(document.elementFromPoint(point.x, point.y) ?? desk).cursor)
    .toBe('grab');
  await studio.userEvent.pointer({ coords: point, keys: '[MouseLeft>]' });
  await expect.poll(() => getComputedStyle(desk).cursor).toBe('grabbing');
  await studio.userEvent.pointer({ coords: { x: point.x - 40, y: point.y - 40 } });
  await studio.userEvent.pointer({ keys: '[/MouseLeft]' });
  await studio.userEvent.keyboard('[/Space]');
  await expect.poll(() => [desk.scrollLeft, desk.scrollTop]).toEqual(before.map((n) => n + 40));
  await expect
    .element(preview(studio).getByText('Selected Series', { exact: true }))
    .not.toBeInTheDocument();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  expect(await readDocument(studio)).toEqual(bars().spec);
});

test('Space activates the focused Refine tab without entering pan mode', async () => {
  const studio = await renderStudio({ project: bars() });
  await studio.getByRole('tab', { name: 'Chart type', exact: true }).click();
  const refine = studio.getByRole('tab', { name: 'Refine', exact: true });
  refine.element().focus();
  await studio.userEvent.hover(deskOf(studio), { position: { x: 8, y: 8 } });
  const desk = await deskOf(studio).findElement();
  await studio.userEvent.keyboard('[Space>]');
  await studio.userEvent.hover(deskOf(studio), { position: { x: 8, y: 8 } });
  expect(getComputedStyle(desk).cursor).not.toBe('grab');
  await studio.userEvent.keyboard('[/Space]');
  await expect.element(refine).toHaveAttribute('aria-selected', 'true');
  await expect.element(studio.getByRole('tabpanel', { name: 'Refine', exact: true })).toBeVisible();
  expect(getComputedStyle(desk).cursor).not.toBe('grab');
});

test('Space types into a focused text field while the pointer is over the desk', async () => {
  const studio = await renderStudio({ project: annotatedProject(), hash: '#/visualize/annotate' });
  await preview(studio).getByText('Amazon pulls away from its peers', { exact: true }).dblClick();
  const editor = preview(studio).getByRole('textbox');
  await expect.element(editor).toBeVisible();
  await studio.userEvent.keyboard('{End}');
  await studio.userEvent.hover(deskOf(studio), { position: { x: 8, y: 8 } });
  await studio.userEvent.keyboard('[Space>]');
  await expect.element(editor).toHaveValue('Amazon pulls away from its peers ');
  expect(getComputedStyle(deskOf(studio).element()).cursor).not.toBe('grab');
  await studio.userEvent.keyboard('[/Space]');
});

test('the bottom-right resize handle clears Zoom after scrolling a Desktop paper to the end', async () => {
  const studio = await renderStudio({ project: bars() });
  await studio
    .getByRole('radiogroup', { name: 'Preview width' })
    .getByText('Desktop', { exact: true })
    .click();
  await menuLevel(studio, 200);
  const desk = await deskOf(studio).findElement();
  desk.scrollTo(desk.scrollWidth, desk.scrollHeight);
  const width = studio.getByRole('separator', { name: 'Chart width', exact: true });
  const height = studio.getByRole('separator', { name: 'Chart height', exact: true });
  const control = studio.getByRole('group', { name: 'Zoom', exact: true });
  await expect
    .poll(() => {
      // The corner grip shares the width handle's x bounds and height handle's y bounds.
      const x = width.element().getBoundingClientRect();
      const y = height.element().getBoundingClientRect();
      const zoomBox = control.element().getBoundingClientRect();
      const deskBox = desk.getBoundingClientRect();
      return [
        desk.scrollLeft > 0 && desk.scrollTop > 0,
        x.right <= deskBox.right && y.bottom <= deskBox.bottom,
        x.left < zoomBox.right &&
          x.right > zoomBox.left &&
          y.top < zoomBox.bottom &&
          y.bottom > zoomBox.top,
      ];
    })
    .toEqual([true, true, false]);
});

test('opening another chart starts at Fit width while undo and hidden steps keep the current zoom', async () => {
  const studio = await renderStudio({
    project: bars(),
    charts: [newProject({ ...bars().spec, chrome: { title: 'Another chart' } })],
  });
  await menuLevel(studio, 50);
  await typeNumber(studio, 'Chart height in pixels', '600');
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(zoom(studio)).toHaveTextContent('50%');
  await goToStep(studio, 'Data');
  await goToStep(studio, 'Visualize');
  await expect.element(zoom(studio)).toHaveTextContent('50%');
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('link', { name: 'Another chart', exact: true }).click();
  await expect.element(zoom(studio)).toHaveTextContent('100%');
  expect(await readDocument(studio)).toEqual({
    ...bars().spec,
    chrome: { title: 'Another chart' },
  });
  await studio
    .getByRole('radiogroup', { name: 'Preview width' })
    .getByText('Desktop', { exact: true })
    .click();
  await expect.element(zoom(studio)).toHaveTextContent('67%');
});
