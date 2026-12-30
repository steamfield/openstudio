/** Exercises a zoomed chart: geometry, selection, dragging, handles, tables, maps and the zoom a change or resize keeps. */

import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { newProject } from '@openstudio/core/project';
import { ratesTable } from '@openstudio/core/test/fixtures/phase-3-projects';
import { loadGeography } from '@openstudio/geography/load';
import { expect, test } from 'vitest';
import { parseAppRoute } from '../../app/routes';
import { goToStep } from '../../test/data-step';
import { annotatedProject } from '../../test/fixtures/annotate-projects';
import { expectUndo, typeNumber } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';
import { preview, readDocument, type Studio, sectionHead } from '../../test/visualize-step';
import { ZOOM_LEVELS } from './ZoomControl';
import { bars, deskOf, menuLevel, paperOf, wheel, zoom } from './zoom.test-support';

async function at67(studio: Studio) {
  await menuLevel(studio, 100);
  await studio.getByRole('button', { name: 'Zoom out', exact: true }).click();
  await studio.getByRole('button', { name: 'Zoom out', exact: true }).click();
  await expect.element(zoom(studio)).toHaveTextContent('67%');
}

test('at 67% the SVG keeps preview geometry, a bar selects correctly and its tooltip follows the pointer', async () => {
  const studio = await renderStudio({ project: bars() });
  await at67(studio);
  const paper = await paperOf(studio);
  const svg = paper.querySelector('svg');
  if (!(svg instanceof SVGSVGElement)) throw new Error('Expected chart SVG');
  await expect
    .poll(() => [
      paper.offsetWidth,
      svg.viewBox.baseVal.width,
      Math.round(paper.getBoundingClientRect().width),
    ])
    .toEqual([768, 768, Math.round(768 * 0.67)]);
  await preview(studio).getByLabelText('South: 20', { exact: true }).click();
  await expect
    .element(preview(studio).getByText('Selected South: 20', { exact: true }))
    .toBeInTheDocument();
  await expect.element(preview(studio).getByRole('tooltip')).toHaveAccessibleName('South Value 20');
  const bar = preview(studio).getByLabelText('North: 10', { exact: true });
  await studio.userEvent.hover(bar);
  const tooltip = preview(studio).getByRole('tooltip');
  await expect.element(tooltip).toBeVisible();
  const bounds = bar.element().getBoundingClientRect();
  await expect.element(tooltip).toHaveAccessibleName('North Value 10');
  await expect
    .poll(() => {
      const tip = tooltip.element().getBoundingClientRect();
      return (
        Math.abs(tip.left - (bounds.left + bounds.width / 2)) < 24 &&
        Math.abs(tip.top - (bounds.top + bounds.height / 2)) < 24
      );
    })
    .toBe(true);
  await goToStep(studio, 'Publish');
  await preview(studio).getByLabelText('South: 20', { exact: true }).click();
  const evidence = studio.getByRole('region', { name: 'Observation details', exact: true });
  await expect
    .element(evidence.getByRole('heading', { name: 'Pinned evidence', exact: true }))
    .toBeVisible();
  expect(
    evidence
      .getByRole('term')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['Region', 'Value']);
  expect(
    evidence
      .getByRole('definition')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['South', '20']);
  await evidence.getByRole('button', { name: 'Close observation details', exact: true }).click();
});

test('at 67% a dragged note follows the pointer and the title editor overlays the title', async () => {
  const studio = await renderStudio({ project: annotatedProject(), hash: '#/visualize/annotate' });
  await at67(studio);
  const title = preview(studio).getByText('Amazon pulls away from its peers', { exact: true });
  const bounds = title.element().getBoundingClientRect();
  await title.dblClick();
  const editor = preview(studio).getByRole('textbox');
  await expect.element(editor).toBeVisible();
  const editing = editor.element().getBoundingClientRect();
  expect(Math.abs(editing.left - bounds.left)).toBeLessThan(5);
  expect(Math.abs(editing.top - bounds.top)).toBeLessThan(5);
  await studio.userEvent.keyboard('{Escape}');
  const note = preview(studio).getByText('Peak', { exact: true });
  const before = note.element().getBoundingClientRect();
  await studio.userEvent.pointer({ target: note, keys: '[MouseLeft>]' });
  await studio.userEvent.pointer({
    coords: { x: before.left + before.width / 2 + 67, y: before.top + before.height / 2 + 33.5 },
  });
  await studio.userEvent.pointer({ keys: '[/MouseLeft]' });
  await expect
    .poll(() => Math.round(note.element().getBoundingClientRect().left - before.left))
    .toBe(67);
  await expect
    .poll(() => Math.abs(note.element().getBoundingClientRect().top - before.top - 33.5) < 1)
    .toBe(true);
  await expectUndo(studio, 'Move the note “Peak”');
});

test('at 50% handles stay screen size and 100 screen pixels resize the true height by 200', async () => {
  const studio = await renderStudio({ project: bars() });
  await menuLevel(studio, 50);
  const paper = await paperOf(studio);
  const before = await readDocument(studio);
  const handle = studio.getByRole('separator', { name: 'Chart height', exact: true });
  expect(handle.element().getBoundingClientRect().height).toBe(8);
  const rect = handle.element().getBoundingClientRect();
  await studio.userEvent.pointer({ target: handle, keys: '[MouseLeft>]' });
  await studio.userEvent.pointer({
    coords: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 + 100 },
  });
  await expect.poll(() => [paper.offsetWidth, paper.offsetHeight]).toEqual([768, 600]);
  await expect.element(studio.getByRole('status').filter({ hasText: '768 × 600' })).toBeVisible();
  await studio.userEvent.pointer({ keys: '[/MouseLeft]' });
  await expectUndo(studio, 'Set chart height');
  expect(await readDocument(studio)).toEqual({ ...before, height: 600 });
  const width = studio.getByRole('separator', { name: 'Chart width', exact: true });
  const edge = width.element().getBoundingClientRect();
  expect(edge.width).toBe(8);
  await studio.userEvent.pointer({ target: width, keys: '[MouseLeft>]' });
  await studio.userEvent.pointer({
    coords: { x: edge.left + edge.width / 2 + 50, y: edge.top + edge.height / 2 },
  });
  await studio.userEvent.pointer({ keys: '[/MouseLeft]' });
  await expect.poll(() => [paper.offsetWidth, paper.offsetHeight]).toEqual([968, 600]);
});

test('a table keeps its wide columns at 67%', async () => {
  const studio = await renderStudio({ project: newProject(ratesTable) });
  await typeNumber(studio, 'Width in pixels', '1280');
  const table = preview(studio).getByRole('grid', { name: 'Data table with 3 rows', exact: true });
  await menuLevel(studio, 100);
  const before = table.element().getBoundingClientRect().width;
  await at67(studio);
  const paper = await paperOf(studio);
  await expect.poll(() => paper.offsetWidth).toBe(1280);
  expect(
    table
      .getByRole('columnheader')
      .elements()
      .map((header) => header.textContent),
  ).toEqual(['Year', 'Rate']);
  expect(table.element().getBoundingClientRect().width / 0.67).toBeCloseTo(before, 0);
  expect(await readDocument(studio)).toEqual(ratesTable);
});

test('a map owns modified wheel gestures while the desk background still zooms', async () => {
  const states = await loadGeography('us-states');
  const result = applyOperation(
    newChartFromText('State,Rate\nTexas,4.2\nOhio,3.1'),
    { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-states' } },
    { now: () => 0, newId: () => 'id', geography: () => states },
  );
  if (!result.ok) throw new Error(result.message);
  const studio = await renderStudio({ project: result.project });
  await at67(studio);
  const mapPaper = await paperOf(studio);
  const initialSvg = mapPaper.querySelector('svg');
  if (!initialSvg) throw new Error('Expected map SVG');
  const initialBounds = initialSvg.getBoundingClientRect();
  wheel(
    initialSvg,
    -100,
    initialBounds.left + initialBounds.width / 2,
    initialBounds.top + initialBounds.height / 2,
  );
  await expect.element(zoom(studio)).toHaveTextContent('67%');
  await sectionHead(studio, /^Readers/).click();
  await studio.getByRole('tabpanel').getByText('Let readers zoom', { exact: true }).click();
  const paper = await paperOf(studio);
  const svg = paper.querySelector('svg');
  if (!svg) throw new Error('Expected map SVG');
  const rect = svg.getBoundingClientRect();
  const camera = paper.querySelector('[data-oc-map-camera]');
  if (!camera) throw new Error('Expected map camera');
  const before = camera.getAttribute('transform');
  wheel(svg, -100, rect.left + rect.width / 2, rect.top + rect.height / 2);
  await expect.poll(() => camera.getAttribute('transform')).not.toBe(before);
  await expect.element(zoom(studio)).toHaveTextContent('67%');
  const desk = await deskOf(studio).findElement();
  const background = desk.getBoundingClientRect();
  wheel(desk, -100, background.left + 10, background.top + 10);
  await expect.element(zoom(studio)).toHaveTextContent('75%');
});

test('outside chart changes, Undo and Redo preserve the chosen zoom', async () => {
  const initial = bars();
  const studio = await renderStudio({ project: initial, store: 'local' });
  if (!studio.local) throw new Error('Expected local mode');
  await menuLevel(studio, 50);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart');
  const changed = { ...initial, spec: { ...initial.spec, height: 600 } };
  await studio.local.writeFile(`charts/${route.id}.studio.json`, JSON.stringify(changed, null, 2));
  const paper = await paperOf(studio);
  await expect.poll(() => paper.offsetHeight).toBe(600);
  await expect.element(zoom(studio)).toHaveTextContent('50%');
  expect(await readDocument(studio)).toEqual(changed.spec);
  await expectUndo(studio, 'change made outside the editor');
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => paper.offsetHeight).toBe(400);
  await expect.element(zoom(studio)).toHaveTextContent('50%');
  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.poll(() => paper.offsetHeight).toBe(600);
  await expect.element(zoom(studio)).toHaveTextContent('50%');
});

test('a handle drag past the desk keeps its zoom and leaves the right edge in view; Escape keeps Fit', async () => {
  const studio = await renderStudio({ project: bars() });
  const paper = await paperOf(studio);
  const desk = await deskOf(studio).findElement();
  const handle = studio.getByRole('separator', { name: 'Chart width', exact: true });
  await expect.element(zoom(studio)).toHaveTextContent('100%');
  const edge = handle.element().getBoundingClientRect();
  const point = { x: edge.left + edge.width / 2, y: edge.top + edge.height / 2 };
  const padding = getComputedStyle(desk);
  const available =
    desk.clientWidth -
    Number.parseFloat(padding.paddingLeft) -
    Number.parseFloat(padding.paddingRight);
  const delta = available - (available + paper.offsetWidth) / 2 + 40;
  const width = available + 40;

  // Escape cancels the drag and leaves Fit on: a narrow width afterwards still fits.
  await studio.userEvent.pointer({ target: handle, keys: '[MouseLeft>]' });
  await studio.userEvent.pointer({ coords: { x: point.x + delta, y: point.y } });
  await expect.poll(() => paper.offsetWidth).toBe(width);
  await studio.userEvent.keyboard('{Escape}');
  await studio.userEvent.pointer({ keys: '[/MouseLeft]' });
  await expect
    .poll(() => [zoom(studio).element().textContent, paper.offsetWidth])
    .toEqual(['100%', 768]);
  await typeNumber(studio, 'Width in pixels', '1800');
  const fit = ZOOM_LEVELS.filter((level) => level <= 100 && (1800 * level) / 100 <= available).at(
    -1,
  );
  await expect.element(zoom(studio)).toHaveTextContent(`${fit}%`);
  await typeNumber(studio, 'Width in pixels', '768');
  await expect.element(zoom(studio)).toHaveTextContent('100%');

  // A finished drag past the desk keeps 100% and scrolls the desk to the new right edge.
  await studio.userEvent.pointer({ target: handle, keys: '[MouseLeft>]' });
  // The pointer ends over the inspector, past the desk's right edge.
  await studio.userEvent.pointer({ coords: { x: point.x + delta + 200, y: point.y } });
  await studio.userEvent.pointer({ keys: '[/MouseLeft]' });
  await expect
    .poll(() => {
      const right = handle.element().getBoundingClientRect().right;
      const view = desk.getBoundingClientRect();
      return [
        zoom(studio).element().textContent,
        paper.offsetWidth,
        Math.round(paper.getBoundingClientRect().width),
        right > view.left && right <= view.right,
      ];
    })
    .toEqual(['100%', width + 200, width + 200, true]);

  // Fit is off now: a wider typed width scrolls at 100% instead of zooming out.
  await typeNumber(studio, 'Width in pixels', '1500');
  await expect.poll(() => paper.offsetWidth).toBe(1500);
  await expect.element(zoom(studio)).toHaveTextContent('100%');
  expect(await readDocument(studio)).toEqual(bars().spec);
});

test('arrow keys on the width handle keep the zoom', async () => {
  const studio = await renderStudio({ project: bars() });
  await studio
    .getByRole('radiogroup', { name: 'Preview width' })
    .getByText('Desktop', { exact: true })
    .click();
  await expect.element(zoom(studio)).toHaveTextContent('67%');
  const handle = studio.getByRole('separator', { name: 'Chart width', exact: true });
  await handle.click();
  await studio.userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}');
  await expect.element(handle).toHaveAttribute('aria-valuenow', '1344');
  await studio.userEvent.keyboard('{End}');
  await expect.element(handle).toHaveAttribute('aria-valuenow', '2400');
  const desk = await deskOf(studio).findElement();
  // The focused edge stays in view at the kept zoom.
  await expect
    .poll(() => {
      const right = handle.element().getBoundingClientRect().right;
      const view = desk.getBoundingClientRect();
      return right > view.left && right <= view.right;
    })
    .toBe(true);
  await typeNumber(studio, 'Width in pixels', '1600');
  await expect.element(handle).toHaveAttribute('aria-valuenow', '1600');
  await expect.element(zoom(studio)).toHaveTextContent('67%');
});

test('an arrow key that cannot move the width edge leaves Fit width on', async () => {
  const studio = await renderStudio({ project: bars() });
  await typeNumber(studio, 'Width in pixels', '280');
  const handle = studio.getByRole('separator', { name: 'Chart width', exact: true });
  await expect.element(handle).toHaveAttribute('aria-valuenow', '280');
  await handle.click();
  await studio.userEvent.keyboard('{Home}{ArrowLeft}');
  await expect.element(handle).toHaveAttribute('aria-valuenow', '280');
  await studio
    .getByRole('radiogroup', { name: 'Preview width' })
    .getByText('Desktop', { exact: true })
    .click();
  await expect.element(zoom(studio)).toHaveTextContent('67%');
});
