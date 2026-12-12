/** Pointer and keyboard sizing through the real paper edges. */

import { newProject } from '@openstudio/core/project';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { expect, test } from 'vitest';
import type { Locator } from 'vitest/browser';
import { parseAppRoute } from '../../app/routes';
import { expectUndo, typeNumber } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';
import { goToStep, preview, readDocument, type Studio } from '../../test/visualize-step';

// Keep both versions of this imported spec identical except for the category that chartType.choose refuses.
function project(repeats = false) {
  return newProject({
    mark: 'bar',
    animation: false,
    data: dataTable([
      { Region: 'North', Value: 10 },
      { Region: repeats ? 'North' : 'South', Value: 20 },
    ]).rows,
    encoding: {
      x: { field: 'Region', type: 'nominal' },
      y: { field: 'Value', type: 'quantitative' },
    },
    chrome: { title: 'Regional values' },
  });
}
/** The paper once the chart has drawn, so a height read from it is the drawn height. */
async function drawnPaper(studio: Studio): Promise<HTMLElement> {
  const paper = await preview(studio).findElement();
  if (!(paper instanceof HTMLElement)) throw new Error('Expected HTML paper');
  // The chart draws once its fonts load; before that the paper has a provisional height.
  await document.fonts.ready;
  await expect.element(preview(studio).getByRole('img').first()).toBeVisible();
  return paper;
}

async function start(studio: Studio, handle: Locator) {
  await studio.userEvent.pointer({ target: handle, keys: '[MouseLeft>]' });
  const rect = handle.element().getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}
async function move(studio: Studio, origin: { x: number; y: number }, x: number, y: number) {
  // Absolute coordinates avoid hover's hit-test wait: pointer capture owns the event even
  // when the pointer leaves the 8px edge.
  await studio.userEvent.pointer({ coords: { x: origin.x + x, y: origin.y + y } });
}
async function release(studio: Studio) {
  await studio.userEvent.pointer({ keys: '[/MouseLeft]' });
}

test('a bottom drag previews 100 pixels then commits exactly one undo step', async () => {
  const studio = await renderStudio({ project: project() });
  const paper = await drawnPaper(studio);
  const before = await readDocument(studio);
  const height = paper.offsetHeight;
  const handle = studio.getByRole('separator', { name: 'Chart height', exact: true });
  const origin = await start(studio, handle);
  await move(studio, origin, 0, 40);
  await expect.poll(() => paper.offsetHeight).toBe(height + 40);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  // Move another 60px from the first draft.
  await move(studio, origin, 0, 100);
  await expect.poll(() => paper.offsetHeight).toBe(height + 100);
  await expect
    .element(studio.getByRole('status').filter({ hasText: `768 × ${height + 100}` }))
    .toBeVisible();
  await release(studio);
  await expectUndo(studio, 'Set chart height');
  expect(await readDocument(studio)).toEqual({ ...before, height: height + 100 });
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => paper.offsetHeight).toBe(height);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('a bottom drag on a grow layout moves the saved height, not the drawn one', async () => {
  const grown = project();
  const studio = await renderStudio({
    project: { ...grown, spec: { ...grown.spec, chromeLayout: 'grow', height: 400 } },
  });
  const paper = await drawnPaper(studio);
  const before = await readDocument(studio);
  const drawn = paper.offsetHeight;
  const handle = studio.getByRole('separator', { name: 'Chart height', exact: true });
  const origin = await start(studio, handle);
  await move(studio, origin, 0, 100);
  await expect.element(studio.getByRole('status').filter({ hasText: '768 × 500' })).toBeVisible();
  await expect.poll(() => paper.offsetHeight > drawn).toBe(true);
  await release(studio);
  await expectUndo(studio, 'Set chart height');
  expect(await readDocument(studio)).toEqual({ ...before, height: 500 });
});

test('Escape cancels a draft without history or losing the selected bar', async () => {
  const studio = await renderStudio({ project: project() });
  const paper = await drawnPaper(studio);
  await preview(studio).getByLabelText('North: 10', { exact: true }).click();
  const selected = () => paper.querySelector('.oc-selection-overlay') !== null;
  await expect.poll(selected).toBe(true);
  const height = paper.offsetHeight;
  const handle = studio.getByRole('separator', { name: 'Chart height', exact: true });
  const origin = await start(studio, handle);
  await move(studio, origin, 0, 100);
  await expect.poll(() => paper.offsetHeight).toBe(height + 100);
  await studio.userEvent.keyboard('{Escape}');
  await release(studio);
  await expect.poll(() => [paper.offsetHeight, selected()]).toEqual([height, true]);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('right dragging doubles a centred width and follows one-for-one beyond the desk', async () => {
  const studio = await renderStudio({ project: project() });
  await studio.getByRole('button', { name: /^Zoom, / }).click();
  await studio.getByRole('menuitem', { name: '100%', exact: true }).click();
  const paper = await drawnPaper(studio);
  const handle = studio.getByRole('separator', { name: 'Chart width', exact: true });
  await typeNumber(studio, 'Width in pixels', '500');
  const centred = await start(studio, handle);
  await move(studio, centred, 50, 0);
  await release(studio);
  await expect.poll(() => paper.offsetWidth).toBe(600);
  await expect.element(studio.getByRole('textbox', { name: 'Width in pixels' })).toHaveValue('600');
  await typeNumber(studio, 'Width in pixels', '1000');
  await expect.poll(() => paper.offsetWidth).toBe(1000);
  const desk = await studio.getByRole('region', { name: 'Chart desk', exact: true }).findElement();
  desk.scrollLeft = desk.scrollWidth;
  const anchored = await start(studio, handle);
  await move(studio, anchored, 50, 0);
  await release(studio);
  await expect.poll(() => paper.offsetWidth).toBe(1050);
  await expect
    .element(studio.getByRole('textbox', { name: 'Width in pixels' }))
    .toHaveValue('1050');
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('height arrow runs group into one undo step and the edges reset from the keyboard', async () => {
  const studio = await renderStudio({ project: project() });
  const paper = await drawnPaper(studio);
  const height = paper.offsetHeight;
  const handle = studio.getByRole('separator', { name: 'Chart height', exact: true });
  await handle.click();
  await studio.userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
  await expect.poll(() => paper.offsetHeight).toBe(height + 48);
  await expect.element(handle).toHaveAttribute('aria-valuenow', String(height + 48));
  await expectUndo(studio, 'Set chart height');
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => paper.offsetHeight).toBe(height);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await handle.click();
  await studio.userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
  await expect.poll(() => paper.offsetHeight).toBe(height + 64);
  await studio.userEvent.keyboard('{Enter}');
  await expect.poll(() => paper.offsetHeight).toBe(height);
  const width = studio.getByRole('separator', { name: 'Chart width', exact: true });
  await width.click();
  await studio.userEvent.keyboard('{Home}');
  await expect.poll(() => paper.offsetWidth).toBe(280);
  await studio.userEvent.keyboard('{End}');
  await expect.poll(() => paper.offsetWidth).toBe(2400);
  await studio.userEvent.keyboard('{Enter}');
  await expect.poll(() => paper.offsetWidth).toBe(768);
  await handle.click();
  await studio.userEvent.keyboard('{Home}');
  await expect.poll(() => paper.offsetHeight).toBe(200);
  await studio.userEvent.keyboard('{End}');
  await expect.poll(() => paper.offsetHeight).toBe(2400);
  await handle.dblClick();
  await expect.poll(() => paper.offsetHeight).toBe(height);
  await typeNumber(studio, 'Width in pixels', '500');
  await width.dblClick();
  await expect.poll(() => paper.offsetWidth).toBe(768);
});

test('Desktop paper stays 1280 with the assistant docked while the repeat banner fits the desk', async () => {
  const studio = await renderStudio({ project: project(true) });
  await studio.getByRole('button', { name: /^Zoom, / }).click();
  await studio.getByRole('menuitem', { name: '100%', exact: true }).click();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await studio
    .getByRole('radiogroup', { name: 'Preview width' })
    .getByText('Desktop', { exact: true })
    .click();
  const paper = await drawnPaper(studio);
  const desk = await studio.getByRole('region', { name: 'Chart desk', exact: true }).findElement();
  const banner = await studio
    .getByRole('main', { name: 'Canvas' })
    .getByText('1 category repeats. Sum them, average them, or show a table.', { exact: true })
    .findElement();
  await expect.poll(() => paper.offsetWidth).toBe(1280);
  expect(desk.scrollWidth).toBeGreaterThan(desk.clientWidth);
  expect(banner.getBoundingClientRect().right).toBeLessThanOrEqual(
    desk.getBoundingClientRect().right,
  );
  expect(paper.getBoundingClientRect().left).toBe(
    desk.getBoundingClientRect().left +
      Number.parseFloat(getComputedStyle(paper.parentElement ?? desk).paddingLeft),
  );
  await goToStep(studio, 'Publish');
  await expect
    .element(studio.getByRole('separator', { name: 'Chart width', exact: true }))
    .not.toBeInTheDocument();
});

test('the corner snaps both dimensions and dragging clamps at the height and width limits', async () => {
  const studio = await renderStudio({ project: project() });
  await typeNumber(studio, 'Width in pixels', '500');
  await typeNumber(studio, 'Chart height in pixels', '500');
  const before = await readDocument(studio);
  const paper = await drawnPaper(studio);
  await expect.poll(() => [paper.offsetWidth, paper.offsetHeight]).toEqual([500, 500]);
  const rect = paper.getBoundingClientRect();
  const origin = { x: rect.right - 1, y: rect.bottom - 1 };
  await studio.userEvent.keyboard('{Shift>}');
  await studio.userEvent.pointer({
    target: preview(studio),
    coords: { x: 499, y: 499 },
    keys: '[MouseLeft>]',
  });
  await move(studio, origin, 13, 17);
  await expect.poll(() => [paper.offsetWidth, paper.offsetHeight]).toEqual([530, 520]);
  await expect
    .element(studio.getByRole('textbox', { name: 'Chart height in pixels' }))
    .toHaveValue('520');
  await release(studio);
  await studio.userEvent.keyboard('{/Shift}');
  expect(await readDocument(studio)).toEqual({ ...before, height: 520 });
  const height = studio.getByRole('separator', { name: 'Chart height', exact: true });
  const heightOrigin = await start(studio, height);
  await move(studio, heightOrigin, 0, -1000);
  await expect.poll(() => paper.offsetHeight).toBe(200);
  await move(studio, heightOrigin, 0, 3000);
  await expect.poll(() => paper.offsetHeight).toBe(2400);
  await expect
    .element(studio.getByRole('status').filter({ hasText: /×/ }))
    .toHaveTextContent(`${paper.offsetWidth} × 2400 max`);
  await release(studio);
  await expectUndo(studio, 'Set chart height');
  await studio.userEvent.keyboard('{Enter}');
  const width = studio.getByRole('separator', { name: 'Chart width', exact: true });
  const widthOrigin = await start(studio, width);
  const readout = studio.getByRole('status').filter({ hasText: /×/ });
  await move(studio, widthOrigin, 400, 0);
  await expect
    .poll(() => readout.element().textContent)
    .toMatch(new RegExp(`^\\d+ × ${paper.offsetHeight}$`));
  await move(studio, widthOrigin, -1000, 0);
  await expect.poll(() => paper.offsetWidth).toBe(280);
  await expect.element(readout).toHaveTextContent(`280 min × ${paper.offsetHeight}`);
  await move(studio, widthOrigin, 3000, 0);
  await expect.poll(() => paper.offsetWidth).toBe(2400);
  await expect.element(readout).toHaveTextContent(`2400 max × ${paper.offsetHeight}`);
  await release(studio);
});

test('pointer cancellation and Undo or Redo during a drag discard the draft', async () => {
  const studio = await renderStudio({ project: project() });
  const paper = await drawnPaper(studio);
  const original = paper.offsetHeight;
  const before = await readDocument(studio);
  await typeNumber(studio, 'Chart height in pixels', '600');
  const height = studio.getByRole('separator', { name: 'Chart height', exact: true });
  let pointerId = 0;
  height.element().addEventListener('pointerdown', (event) => {
    if (!(event instanceof PointerEvent)) throw new Error('Expected pointer input');
    pointerId = event.pointerId;
  });
  let origin = await start(studio, height);
  await move(studio, origin, 0, 100);
  await expect.poll(() => paper.offsetHeight).toBe(700);
  height.element().dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId }));
  await release(studio);
  await expect.poll(() => paper.offsetHeight).toBe(600);
  origin = await start(studio, height);
  await move(studio, origin, 0, 100);
  await expect.poll(() => paper.offsetHeight).toBe(700);
  await studio.userEvent.keyboard('{Control>}z{/Control}');
  await release(studio);
  await expect.poll(() => paper.offsetHeight).toBe(original);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  expect(await readDocument(studio)).toEqual(before);
  origin = await start(studio, height);
  await move(studio, origin, 0, 100);
  await expect.poll(() => paper.offsetHeight).toBe(original + 100);
  await studio.userEvent.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
  await release(studio);
  await expect.poll(() => paper.offsetHeight).toBe(600);
  expect(await readDocument(studio)).toEqual({ ...before, height: 600 });
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => paper.offsetHeight).toBe(original);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('an outside chart change cancels the drag without adding a height edit', async () => {
  const initial = project();
  const studio = await renderStudio({ project: initial, store: 'local' });
  if (!studio.local) throw new Error('Expected local mode');
  const paper = await drawnPaper(studio);
  const original = paper.offsetHeight;
  const height = studio.getByRole('separator', { name: 'Chart height', exact: true });
  const origin = await start(studio, height);
  await move(studio, origin, 0, 100);
  await expect.poll(() => paper.offsetHeight).toBe(original + 100);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart');
  const outside = {
    ...initial,
    spec: { ...initial.spec, height: 700, chrome: { title: 'Written outside' } },
  };
  await studio.local.writeFile(`charts/${route.id}.studio.json`, JSON.stringify(outside, null, 2));
  expect((await studio.local.request('/charts')).status).toBe(200);
  await expect
    .element(studio.getByRole('button', { name: 'Written outside, document menu', exact: true }))
    .toBeVisible();
  await release(studio);
  await expect.poll(() => paper.offsetHeight).toBe(700);
  await expectUndo(studio, 'change made outside the editor');
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => paper.offsetHeight).toBe(original);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('a width-only drag updates the readout when the automatic height reflows', async () => {
  const initial = project();
  const studio = await renderStudio({
    project: {
      ...initial,
      spec: {
        ...initial.spec,
        chromeLayout: 'grow',
        chrome: {
          title:
            'A detailed regional comparison with enough context to wrap as the paper narrows. '.repeat(
              4,
            ),
        },
      },
    },
  });
  const paper = await drawnPaper(studio);
  const before = await readDocument(studio);
  const height = paper.offsetHeight;
  const handle = studio.getByRole('separator', { name: 'Chart width', exact: true });
  const origin = await start(studio, handle);
  await expect
    .poll(() =>
      studio
        .getByRole('status')
        .filter({ hasText: /^768 ×/ })
        .element()
        .textContent?.trim(),
    )
    .toBe(`768 × ${height}`);
  await move(studio, origin, -100, 0);
  await expect.poll(() => paper.offsetWidth).toBe(568);
  await expect.poll(() => paper.offsetHeight).not.toBe(height);
  await expect
    .poll(
      () =>
        studio
          .getByRole('status')
          .filter({ hasText: /^568 ×/ })
          .element().textContent,
    )
    .toBe(`568 × ${paper.offsetHeight}`);
  await release(studio);
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('a grow chart reports its saved height within the separator range, then measures Auto', async () => {
  const initial = project();
  const studio = await renderStudio({
    project: { ...initial, spec: { ...initial.spec, chromeLayout: 'grow', height: 2400 } },
  });
  const paper = await drawnPaper(studio);
  const handle = studio.getByRole('separator', { name: 'Chart height', exact: true });
  await expect.poll(() => paper.offsetHeight).toBeGreaterThan(2400);
  await expect
    .poll(() => [
      handle.element().getAttribute('aria-valuenow'),
      handle.element().getAttribute('aria-valuemin'),
      handle.element().getAttribute('aria-valuemax'),
    ])
    .toEqual(['2400', '200', '2400']);
  await studio.getByRole('button', { name: 'Clear height', exact: true }).click();
  await expect.poll(() => paper.offsetHeight).toBeLessThan(2400);
  await expect
    .poll(() => [
      handle.element().getAttribute('aria-valuenow'),
      handle.element().getAttribute('aria-valuemin'),
      handle.element().getAttribute('aria-valuemax'),
    ])
    .toEqual([String(paper.offsetHeight), '200', '2400']);
  await expectUndo(studio, 'Reset chart height');
  expect(await readDocument(studio)).toEqual({ ...initial.spec, chromeLayout: 'grow' });
});
