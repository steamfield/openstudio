/** A bar click names one mark for Refine's actions; tools, Escape, other selections and repeats. */
import { expect, test } from 'vitest';
import { bar, outlinedBars, selectedMark } from '../../test/branches';
import { details } from '../../test/canvas-step';
import { goToStep, goToTab } from '../../test/data-step';
import {
  BRANCH_ROWS,
  branchesProject,
  importedBranches,
} from '../../test/fixtures/branches-projects';
import { readChartDocument } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';
import { preview, type Studio, sectionHead } from '../../test/visualize-step';

function tab(studio: Studio, name: 'Refine' | 'Annotate') {
  return studio.getByRole('tab', { name, exact: true });
}

/** The name of the bar the Refine actions are offered for. */
function offeredFor(studio: Studio, name: string) {
  return selectedMark(studio).getByText(name, { exact: true });
}

test('with Text armed, a click on Central places a note there and stays on Annotate', async () => {
  const studio = await renderStudio({
    project: branchesProject(),
    hash: '#/visualize/annotate',
  });
  await studio
    .getByRole('group', { name: 'Add a note', exact: true })
    .getByRole('button', { name: 'Text', exact: true })
    .click();
  // The armed tool lies over the bars, so the pointer lands on the plot at Central's middle.
  const chart = preview(studio);
  const area = (await chart.findElement()).getBoundingClientRect();
  const central = bar(studio, 'Central: 8.7k').element().getBoundingClientRect();
  await chart.click({
    position: {
      x: central.left + central.width / 2 - area.left,
      y: central.top + central.height / 2 - area.top,
    },
  });
  const editor = preview(studio).getByRole('textbox');
  await expect.element(editor).toHaveFocus();
  await editor.fill('Placed');
  await studio.userEvent.keyboard('{Enter}');
  expect((await readChartDocument(studio)).annotations).toEqual([
    { id: expect.any(String), type: 'text', x: expect.any(Number), y: 'Central', text: 'Placed' },
  ]);
  await expect.element(tab(studio, 'Annotate')).toHaveAttribute('aria-selected', 'true');
});

test('with no tool armed, a click on Central opens Refine with Central’s actions', async () => {
  const studio = await renderStudio({
    project: branchesProject(),
    hash: '#/visualize/annotate',
  });
  await bar(studio, 'Central: 8.7k').click();
  await expect.element(tab(studio, 'Refine')).toHaveAttribute('aria-selected', 'true');
  await expect.element(offeredFor(studio, 'Central')).toBeVisible();
  await expect.element(sectionHead(studio, 'Colors')).toHaveAttribute('aria-expanded', 'true');
});

test('a click on another bar replaces the actions and a click on empty plot clears them', async () => {
  const studio = await renderStudio({ project: branchesProject() });
  await bar(studio, 'Central: 8.7k').click();
  await expect.element(offeredFor(studio, 'Central')).toBeVisible();
  await bar(studio, 'Valley: 6.7k').click();
  await expect.element(offeredFor(studio, 'Valley')).toBeVisible();
  await expect.element(offeredFor(studio, 'Central')).not.toBeInTheDocument();
  const chart = preview(studio);
  const bounds = (await chart.findElement()).getBoundingClientRect();
  await chart.click({ position: { x: bounds.width - 8, y: 8 } });
  await expect.element(selectedMark(studio)).not.toBeInTheDocument();
});

test('Escape on the chart clears the clicked bar', async () => {
  const studio = await renderStudio({ project: branchesProject() });
  await bar(studio, 'Central: 8.7k').click();
  await expect.element(offeredFor(studio, 'Central')).toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(selectedMark(studio)).not.toBeInTheDocument();
});

test('Clear the selection on Colors drops the clicked bar', async () => {
  const studio = await renderStudio({ project: branchesProject() });
  await bar(studio, 'Central: 8.7k').click();
  await expect.element(offeredFor(studio, 'Central')).toBeVisible();
  await studio.getByRole('button', { name: 'Clear the selection', exact: true }).click();
  await expect.element(selectedMark(studio)).not.toBeInTheDocument();
});

test('a repeated label offers no bar actions and keeps the general color controls', async () => {
  const studio = await renderStudio({
    project: importedBranches([...BRANCH_ROWS, { Branch: 'Central', Visits: 900 }]),
  });
  await bar(studio, 'Lake: 3.2k').click();
  await expect.element(offeredFor(studio, 'Lake')).toBeVisible();
  await bar(studio, 'Central: 900').click();
  await expect.element(selectedMark(studio)).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Color by', exact: true }))
    .toBeVisible();
});

test('a keyboard selection of the title replaces the clicked bar', async () => {
  const studio = await renderStudio({ project: branchesProject() });
  await bar(studio, 'Central: 8.7k').click();
  await expect.element(offeredFor(studio, 'Central')).toBeVisible();
  await studio.userEvent.keyboard('{Tab}');
  await expect.element(tab(studio, 'Refine')).toHaveAttribute('aria-selected', 'true');
  await studio.userEvent.keyboard('[Space]');
  await expect.element(tab(studio, 'Annotate')).toHaveAttribute('aria-selected', 'true');
  await goToTab(studio, 'Refine');
  await expect.element(sectionHead(studio, /^Colors/)).toBeVisible();
  await expect.element(selectedMark(studio)).not.toBeInTheDocument();
});

test('a bar click on Publish only pins its values and leaves Visualize without bar actions', async () => {
  const studio = await renderStudio({ project: branchesProject() });
  await goToStep(studio, 'Publish');
  await bar(studio, 'Central: 8.7k').click();
  await expect
    .element(details(studio).getByRole('heading', { name: 'Pinned evidence', exact: true }))
    .toBeVisible();
  await goToStep(studio, 'Visualize');
  await goToTab(studio, 'Refine');
  await expect.element(sectionHead(studio, /^Colors/)).toBeVisible();
  await expect.element(selectedMark(studio)).not.toBeInTheDocument();
});

test.each([
  ['bar', '#/visualize/refine'],
  ['column', '#/visualize/annotate'],
] as const)('only the clicked %s has an outline', async (noun, hash) => {
  const studio = await renderStudio({ project: branchesProject(noun), hash });
  const central = bar(studio, 'Central: 8.7k');
  await central.click();
  await expect
    .element(selectedMark(studio, noun).getByText('Central', { exact: true }))
    .toBeVisible();
  await expect.poll(() => outlinedBars(studio)).toEqual([['Central: 8.7k']]);
  await studio.userEvent.keyboard('{Escape}');
  await expect.poll(() => outlinedBars(studio)).toEqual([]);
});
