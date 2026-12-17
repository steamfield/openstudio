/** The docked panels' sides, widths and visibility in the real editor frame. */

import { expect, test } from 'vitest';
import { bar } from '../test/branches';
import { branchesProject } from '../test/fixtures/branches-projects';
import { expectUndo } from '../test/refine-controls';
import { renderStudio } from '../test/studio';
import { preview } from '../test/visualize-step';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

/** Opens Refine on the many-bar chart, selects Central and returns its highlight button, far down the tab. */
async function highlightControlDeepInRefine(studio: Studio) {
  await bar(studio, 'Central: 8.7k').click();
  const highlight = studio.getByRole('button', { name: 'Highlight Central', exact: true });
  await expect.element(highlight).toBeVisible();
  return highlight;
}

/** The top edge of the Visualize tab row, which must not move when the tab body scrolls. */
function tabRowTop(studio: Studio): number {
  return studio.getByRole('tab', { name: 'Layout', exact: true }).element().getBoundingClientRect()
    .top;
}

function regions(studio: Studio) {
  return {
    assistant: studio.getByRole('region', { name: 'Assistant', exact: true, includeHidden: true }),
    inspector: studio.getByRole('complementary', { name: 'Inspector', includeHidden: true }),
    canvas: studio.getByRole('main', { name: 'Canvas' }),
  };
}

/**
 * Left and right edges, rounded, of each named region. The assistant's region sits inside its
 * dock's 1px desk-facing rule, so its box stops a pixel short of the dock's edge on that side.
 */
function edges(studio: Studio, names: ('assistant' | 'inspector' | 'canvas')[]) {
  const all = regions(studio);
  return names.map((name) => {
    const box = all[name].element().getBoundingClientRect();
    return [name, Math.round(box.left), Math.round(box.right)];
  });
}

async function moveWith(studio: Studio, item: string) {
  await studio.getByRole('button', { name: 'Arrange panels', exact: true }).click();
  await studio.getByRole('menuitem', { name: item, exact: true }).click();
}

test('both panels fit at 1280, and the Arrange panels menu docks each to either edge with the assistant outermost', async () => {
  const studio = await renderStudio();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(regions(studio).assistant).toBeVisible();
  await expect.element(regions(studio).inspector).toBeVisible();
  expect(edges(studio, ['assistant', 'canvas', 'inspector'])).toEqual([
    ['assistant', 0, 319],
    ['canvas', 320, 960],
    ['inspector', 960, 1280],
  ]);

  await moveWith(studio, 'Move inspector to the left');
  await expect
    .poll(() => edges(studio, ['assistant', 'inspector', 'canvas']))
    .toEqual([
      ['assistant', 0, 319],
      ['inspector', 320, 640],
      ['canvas', 640, 1280],
    ]);

  await moveWith(studio, 'Move assistant to the right');
  await expect
    .poll(() => edges(studio, ['inspector', 'canvas', 'assistant']))
    .toEqual([
      ['inspector', 0, 320],
      ['canvas', 320, 960],
      ['assistant', 961, 1280],
    ]);

  await moveWith(studio, 'Move inspector to the right');
  await expect
    .poll(() => edges(studio, ['canvas', 'inspector', 'assistant']))
    .toEqual([
      ['canvas', 0, 640],
      ['inspector', 640, 960],
      ['assistant', 961, 1280],
    ]);
});

test('the Data step fills the room beside the assistant on either side', async () => {
  const studio = await renderStudio();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  const data = studio.getByRole('main');
  await expect.element(studio.getByRole('region', { name: 'Data', exact: true })).toBeVisible();
  const box = () => {
    const rect = data.element().getBoundingClientRect();
    return [Math.round(rect.left), Math.round(rect.right)];
  };
  expect(box()).toEqual([320, 1280]);
  await studio.getByRole('button', { name: 'Assistant options', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Move to the right', exact: true }).click();
  await expect.poll(box).toEqual([0, 960]);
  await expect
    .element(studio.getByRole('button', { name: 'Inspector', exact: true }))
    .toBeDisabled();
});

test('below the fit width the assistant takes the inspector’s room, and Inspector gives it back', async () => {
  const studio = await renderStudio({ viewport: { width: 1100, height: 900 } });
  const { assistant, inspector } = regions(studio);
  const assistantToggle = studio.getByRole('button', { name: 'Assistant', exact: true });
  const inspectorToggle = studio.getByRole('button', { name: 'Inspector', exact: true });
  await expect.element(inspectorToggle).toHaveAttribute('aria-pressed', 'true');
  await assistantToggle.click();
  await expect.element(assistant).toBeVisible();
  await expect.element(inspector).not.toBeVisible();
  await expect.element(inspectorToggle).toHaveAttribute('aria-pressed', 'false');

  await inspectorToggle.click();
  await expect.element(inspector).toBeVisible();
  await expect.element(assistant).not.toBeVisible();
  await expect.element(assistantToggle).toHaveAttribute('aria-pressed', 'false');
  await expect.element(inspectorToggle).toHaveAttribute('aria-pressed', 'true');
});

test('Inspector hides and shows the inspector and the desk takes its room', async () => {
  const studio = await renderStudio();
  const { inspector } = regions(studio);
  const toggle = studio.getByRole('button', { name: 'Inspector', exact: true });
  await expect.element(inspector).toBeVisible();
  await toggle.click();
  await expect.element(inspector).not.toBeVisible();
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect.element(toggle).toHaveFocus();
  expect(edges(studio, ['canvas'])).toEqual([['canvas', 0, 1280]]);
  await toggle.click();
  await expect.element(inspector).toBeVisible();
  expect(edges(studio, ['canvas', 'inspector'])).toEqual([
    ['canvas', 0, 960],
    ['inspector', 960, 1280],
  ]);
});

test('the splitters resize each panel by keyboard within the desk’s minimum, and double-click resets', async () => {
  const studio = await renderStudio();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  // The panel's region arrives with its lazy chunk, after the dock's separator.
  await expect.element(regions(studio).assistant).toBeInTheDocument();
  const assistantEdge = studio.getByRole('separator', { name: 'Resize assistant' });
  const inspectorEdge = studio.getByRole('separator', { name: 'Resize inspector' });
  await expect.element(assistantEdge).toHaveAttribute('aria-valuenow', '320');
  // 1280 less the 560px desk and the 320px inspector.
  await expect.element(assistantEdge).toHaveAttribute('aria-valuemax', '400');
  await expect.element(assistantEdge).toHaveAttribute('aria-valuemin', '280');

  await assistantEdge.element().focus();
  await studio.userEvent.keyboard('{ArrowRight}');
  await expect.element(assistantEdge).toHaveAttribute('aria-valuenow', '336');
  expect(edges(studio, ['assistant'])).toEqual([['assistant', 0, 335]]);
  await studio.userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}');
  await expect.element(assistantEdge).toHaveAttribute('aria-valuenow', '400');
  await expect.element(inspectorEdge).toHaveAttribute('aria-valuemax', '320');
  await studio.userEvent.keyboard('{Home}');
  await expect.element(assistantEdge).toHaveAttribute('aria-valuenow', '280');

  // A right-docked panel grows leftward.
  await inspectorEdge.element().focus();
  await studio.userEvent.keyboard('{ArrowLeft}');
  await expect.element(inspectorEdge).toHaveAttribute('aria-valuenow', '336');
  expect(edges(studio, ['assistant', 'canvas', 'inspector'])).toEqual([
    ['assistant', 0, 279],
    ['canvas', 280, 944],
    ['inspector', 944, 1280],
  ]);
  await studio.userEvent.dblClick(inspectorEdge);
  await expect.element(inspectorEdge).toHaveAttribute('aria-valuenow', '320');
});

test('selecting a chart part reopens a hidden inspector', async () => {
  const studio = await renderStudio();
  const toggle = studio.getByRole('button', { name: 'Inspector', exact: true });
  await toggle.click();
  await expect.element(regions(studio).inspector).not.toBeVisible();
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'false');

  await preview(studio).getByText('2020', { exact: true }).first().click();
  await expect.element(regions(studio).inspector).toBeVisible();
  await expect.element(toggle).toHaveAttribute('aria-pressed', 'true');
});

test('selecting a chart part below the fit width keeps the assistant open and unhides the inspector behind it', async () => {
  const studio = await renderStudio({ viewport: { width: 1100, height: 900 } });
  const { assistant, inspector } = regions(studio);
  const assistantToggle = studio.getByRole('button', { name: 'Assistant', exact: true });
  const inspectorToggle = studio.getByRole('button', { name: 'Inspector', exact: true });
  await inspectorToggle.click();
  await assistantToggle.click();
  await expect.element(assistant).toBeVisible();
  await expect.element(inspector).not.toBeVisible();

  await preview(studio).getByText('2020', { exact: true }).first().click();
  // The selection is context for the request, so the assistant stays; the inspector is unhidden
  // and shows once the assistant closes.
  await expect.element(assistant).toBeVisible();
  await expect.element(inspector).not.toBeVisible();
  await expect.element(assistantToggle).toHaveAttribute('aria-pressed', 'true');
  await studio.getByRole('button', { name: 'Close the assistant', exact: true }).click();
  await expect.element(inspector).toBeVisible();
  await expect.element(inspectorToggle).toHaveAttribute('aria-pressed', 'true');
});

test('double-click reset stops at the width the other panel leaves, so the inspector stays', async () => {
  const studio = await renderStudio();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(regions(studio).assistant).toBeInTheDocument();
  const assistantEdge = studio.getByRole('separator', { name: 'Resize assistant' });
  const inspectorEdge = studio.getByRole('separator', { name: 'Resize inspector' });
  await assistantEdge.element().focus();
  await studio.userEvent.keyboard('{Home}');
  await expect.element(assistantEdge).toHaveAttribute('aria-valuenow', '280');
  await inspectorEdge.element().focus();
  await studio.userEvent.keyboard('{Shift>}{ArrowLeft}{ArrowLeft}{/Shift}');
  await expect.element(inspectorEdge).toHaveAttribute('aria-valuenow', '440');
  await expect.element(assistantEdge).toHaveAttribute('aria-valuemax', '280');

  await studio.userEvent.dblClick(assistantEdge);
  await expect.element(assistantEdge).toHaveAttribute('aria-valuenow', '280');
  await expect.element(regions(studio).inspector).toBeVisible();
  await expect.element(inspectorEdge).toHaveAttribute('aria-valuenow', '440');
  expect(edges(studio, ['assistant', 'canvas', 'inspector'])).toEqual([
    ['assistant', 0, 279],
    ['canvas', 280, 840],
    ['inspector', 840, 1280],
  ]);
});

test('a control deep in Refine is keyboard-operable once scrolled to, with the tab row fixed', async () => {
  const studio = await renderStudio({
    project: branchesProject(),
    hash: '#/visualize/refine',
    viewport: { width: 1280, height: 800 },
  });
  await expect.element(studio.getByRole('tab', { name: 'Layout', exact: true })).toBeVisible();
  const initial = tabRowTop(studio);
  const highlight = await highlightControlDeepInRefine(studio);
  // Keyboard focus scrolls the control into the tab body; the tabs above must stay put.
  highlight.element().focus();
  await expect.element(highlight).toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Highlight Central');
  expect(tabRowTop(studio)).toBe(initial);
});

test('the inspector keeps its tab row fixed after it is moved to the other edge and hidden then shown', async () => {
  const studio = await renderStudio({
    project: branchesProject(),
    hash: '#/visualize/refine',
    viewport: { width: 1280, height: 800 },
  });
  const inspectorToggle = studio.getByRole('button', { name: 'Inspector', exact: true });
  await moveWith(studio, 'Move inspector to the left');
  await inspectorToggle.click();
  await expect.element(regions(studio).inspector).not.toBeVisible();
  await inspectorToggle.click();
  await expect.element(regions(studio).inspector).toBeVisible();
  const initial = tabRowTop(studio);
  const highlight = await highlightControlDeepInRefine(studio);
  highlight.element().focus();
  await expect.element(highlight).toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Highlight Central');
  expect(tabRowTop(studio)).toBe(initial);
});

test('a drag ignores another pointer and stops resizing once capture is lost', async () => {
  const studio = await renderStudio();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  const edge = studio.getByRole('separator', { name: 'Resize assistant' });
  const handle = edge.element();
  const down = { bubbles: true, button: 0, pointerId: 1, clientX: 320 };
  const move = (pointerId: number, clientX: number) =>
    handle.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId, clientX }));

  const send = (type: string, pointerId: number, clientX: number) =>
    handle.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId, clientX }));

  handle.dispatchEvent(new PointerEvent('pointerdown', down));
  move(1, 360);
  // A second pointer moving, pressing or lifting changes nothing about the first one's drag.
  move(2, 100);
  send('pointerdown', 2, 500);
  move(2, 600);
  send('pointerup', 2, 600);
  send('lostpointercapture', 2, 600);
  // The first pointer's drag is still live after the second one lifted.
  move(1, 380);
  handle.dispatchEvent(new PointerEvent('lostpointercapture', { bubbles: true, pointerId: 1 }));
  move(1, 300);

  // A key step starts from the width the drag left: 380 kept, not 360, 280 or 300.
  await handle.focus();
  await studio.userEvent.keyboard('{ArrowRight}');
  await expect.element(edge).toHaveAttribute('aria-valuenow', '396');
});
